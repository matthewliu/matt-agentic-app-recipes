import { act, fireEvent, screen, within } from '@testing-library/react-native';
import * as React from 'react';
import { AccessibilityInfo, Keyboard, Platform, ScrollView, StyleSheet, View } from 'react-native';

import { ToastProvider } from '@/components/ui/components/toast';
import { SessionMemoryProvider } from '@/components/ui/shell';
import { render } from '@/components/ui/testing';
import { type ChatComposition, theme } from '@/components/ui/theme';

import { parseReply, speakable } from './reply-text';
import ChatScreen, { STARTERS } from './screen';

// Signed-in pages get a toast host from the app shell; Clear chat uses it for Undo.
const renderChat = () =>
  render(
    <ToastProvider>
      <ChatScreen />
    </ToastProvider>
  );

jest.mock('expo-router/head', () => ({ __esModule: true, default: () => null }));
const mockSetString = jest.fn();
jest.mock('expo-clipboard', () => ({ setStringAsync: (text: string) => mockSetString(text) }));
jest.mock('expo-router', () => {
  const ReactActual = jest.requireActual('react');
  return { Link: ({ children }: { children: React.ReactElement }) => ReactActual.Children.only(children) };
});

const line = (event: object) => `${JSON.stringify(event)}\n`;

/** A reply stream the test controls: push text, then finish it, fail it, or leave it open. */
function controlledStream() {
  const queue: string[] = [];
  let wake: (() => void) | null = null;
  let ended = false;
  const stream = (async function* () {
    while (true) {
      if (queue.length) yield queue.shift() as string;
      else if (ended) return;
      else await new Promise<void>((resolve) => (wake = resolve));
    }
  })();
  const nudge = () => {
    wake?.();
    wake = null;
  };
  return {
    stream,
    push: (text: string) => {
      queue.push(line({ type: 'delta', text }));
      nudge();
    },
    finish: () => {
      queue.push(line({ type: 'done' }));
      ended = true;
      nudge();
    },
  };
}

const mockSession = {
  status: 'signed_in',
  email: 'demo@example.com',
  apiStream: jest.fn(),
  apiFetch: jest.fn(),
};
jest.mock('@/session', () => ({ ...jest.requireActual('@/session'), useSession: () => mockSession }));

beforeEach(() => {
  mockSession.apiStream.mockReset();
  mockSession.apiFetch.mockReset();
});

async function sendMessage(text: string) {
  await fireEvent.changeText(screen.getByLabelText('Message'), text);
  await fireEvent.press(screen.getByLabelText('Send'));
}

test('an empty chat explains itself, and a starter fills the message box without sending', async () => {
  await renderChat();
  expect(screen.getByTestId('chat-greeting')).toBeTruthy();
  const [starter] = STARTERS;
  await fireEvent.press(screen.getByText(starter));
  expect(screen.getByLabelText('Message').props.value).toBe(starter);
  expect(mockSession.apiStream).not.toHaveBeenCalled();
});

test('a reply streams in, then the status says it is complete', async () => {
  const reply = controlledStream();
  mockSession.apiStream.mockResolvedValueOnce(reply.stream);
  await renderChat();
  await sendMessage('  Hello  ');
  expect(mockSession.apiStream).toHaveBeenCalledWith(
    '/api/ai/chat',
    expect.objectContaining({ method: 'POST', body: { messages: [{ role: 'user', content: 'Hello' }] } })
  );
  expect(screen.getByTestId('chat-status').props.children).toBe('Replying…');
  expect(screen.getByLabelText('Stop')).toBeTruthy();

  await act(async () => reply.push('Hi '));
  await act(async () => reply.push('there'));
  // While the reply is written, a caret follows the text.
  expect(screen.getByText(/^Hi there ▍$/)).toBeTruthy();
  await act(async () => reply.finish());
  expect(screen.getByText('Hi there')).toBeTruthy();
  expect(screen.getByTestId('chat-status').props.children).toBe('Reply complete.');
  expect(within(screen.getByTestId('chat-conversation')).getByText('Hello')).toBeTruthy();
});

test('Stop keeps the partial reply and offers Retry, which sends the same messages again', async () => {
  const first = controlledStream();
  mockSession.apiStream.mockImplementationOnce(async (_path: string, init: { signal: AbortSignal }) => {
    init.signal.addEventListener('abort', () => first.finish());
    return first.stream;
  });
  await renderChat();
  await sendMessage('Hello');
  await act(async () => first.push('Partial'));
  await fireEvent.press(screen.getByLabelText('Stop'));
  expect(screen.getByTestId('chat-status').props.children).toBe('Reply stopped. Send a new message, or Retry to write it again.');
  expect(screen.getByLabelText('Message').props.editable).not.toBe(false);
  expect(screen.getByText('Partial')).toBeTruthy();
  expect(screen.getByText('Stopped before the end')).toBeTruthy();

  const second = controlledStream();
  mockSession.apiStream.mockResolvedValueOnce(second.stream);
  await fireEvent.press(screen.getByText('Retry'));
  expect(mockSession.apiStream).toHaveBeenLastCalledWith(
    '/api/ai/chat',
    expect.objectContaining({ body: { messages: [{ role: 'user', content: 'Hello' }] } })
  );
  await act(async () => {
    second.push('Whole reply');
    second.finish();
  });
  expect(screen.getByText('Whole reply')).toBeTruthy();
  expect(screen.queryByText('Partial')).toBeNull();
  // The reply written again replaces the stopped one, and so loses the mark.
  expect(screen.queryByText('Stopped before the end')).toBeNull();
});

test('after Stop the person can send a new message, and the partial reply stays in the conversation', async () => {
  const first = controlledStream();
  mockSession.apiStream.mockImplementationOnce(async (_path: string, init: { signal: AbortSignal }) => {
    init.signal.addEventListener('abort', () => first.finish());
    return first.stream;
  });
  await renderChat();
  await sendMessage('Hello');
  await act(async () => first.push('Partial'));
  await fireEvent.press(screen.getByLabelText('Stop'));

  mockSession.apiStream.mockResolvedValueOnce(controlledStream().stream);
  await sendMessage('Shorter, please');
  expect(mockSession.apiStream).toHaveBeenLastCalledWith(
    '/api/ai/chat',
    expect.objectContaining({
      body: {
        messages: [
          { role: 'user', content: 'Hello' },
          { role: 'assistant', content: 'Partial' },
          { role: 'user', content: 'Shorter, please' },
        ],
      },
    })
  );
  expect(screen.queryByText('Retry')).toBeNull();
});

test('Stop before any text puts the message back in the box, and Send sends it once', async () => {
  const first = controlledStream();
  mockSession.apiStream.mockImplementationOnce(async (_path: string, init: { signal: AbortSignal }) => {
    init.signal.addEventListener('abort', () => first.finish());
    return first.stream;
  });
  await renderChat();
  await sendMessage('Hello');
  await fireEvent.press(screen.getByLabelText('Stop'));
  expect(screen.getByTestId('chat-status').props.children).toBe('Reply stopped. Your message is back in the box.');
  expect(screen.getByLabelText('Message').props.value).toBe('Hello');
  // The message is in the box, so Send is the retry; a second Retry button would do the same thing.
  expect(screen.queryByText('Retry')).toBeNull();
  // Starters never replace text in the box.
  expect(screen.queryByText(STARTERS[0])).toBeNull();

  mockSession.apiStream.mockResolvedValueOnce(controlledStream().stream);
  await fireEvent.press(screen.getByLabelText('Send'));
  expect(mockSession.apiStream).toHaveBeenLastCalledWith(
    '/api/ai/chat',
    expect.objectContaining({ body: { messages: [{ role: 'user', content: 'Hello' }] } })
  );
  expect(screen.getByLabelText('Message').props.value).toBe('');
});

test('the box stays open while a reply streams, and a draft typed meanwhile is kept', async () => {
  const first = controlledStream();
  mockSession.apiStream.mockImplementationOnce(async (_path: string, init: { signal: AbortSignal }) => {
    init.signal.addEventListener('abort', () => first.finish());
    return first.stream;
  });
  await renderChat();
  await sendMessage('Hello');
  // A read-only box loses focus on a phone, and the keyboard closes. Send is Stop, so a draft cannot go out yet.
  expect(screen.getByLabelText('Message').props.editable).not.toBe(false);
  expect(screen.queryByLabelText('Send')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Message'), 'Next question');
  expect(mockSession.apiStream).toHaveBeenCalledTimes(1);
  // A stop before any text gives the message back, and the draft stays after it.
  await fireEvent.press(screen.getByLabelText('Stop'));
  expect(screen.getByLabelText('Message').props.value).toBe('Hello\n\nNext question');
});

test('an empty reply does not stay in the conversation', async () => {
  const empty = controlledStream();
  mockSession.apiStream.mockResolvedValueOnce(empty.stream);
  await renderChat();
  await sendMessage('Hello');
  await act(async () => empty.finish());
  expect(screen.getByTestId('chat-status').props.children).toBe(
    'The assistant sent an empty reply. Your message is back in the box to send again.'
  );
  expect(screen.getByLabelText('Message').props.value).toBe('Hello');
  expect(screen.queryByTestId('chat-conversation')).toBeNull();
  expect(screen.queryByText('Retry')).toBeNull();
});

test('Clear chat keeps the unsent message, and Undo brings the conversation back', async () => {
  const reply = controlledStream();
  mockSession.apiStream.mockResolvedValueOnce(reply.stream);
  await renderChat();
  await sendMessage('Hello');
  await act(async () => {
    reply.push('Hi');
    reply.finish();
  });
  await fireEvent.changeText(screen.getByLabelText('Message'), 'Not sent yet');
  await fireEvent.press(screen.getByLabelText('Clear chat'));
  expect(screen.getByTestId('chat-greeting')).toBeTruthy();
  expect(screen.getByLabelText('Message').props.value).toBe('Not sent yet');

  await fireEvent.press(screen.getByText('Undo'));
  const conversation = within(screen.getByTestId('chat-conversation'));
  expect(conversation.getByText('Hello')).toBeTruthy();
  expect(conversation.getByText('Hi')).toBeTruthy();
  expect(screen.getByLabelText('Message').props.value).toBe('Not sent yet');
});

test('Undo does not replace a conversation started after the clear', async () => {
  const first = controlledStream();
  mockSession.apiStream.mockResolvedValueOnce(first.stream);
  await renderChat();
  await sendMessage('Old');
  await act(async () => {
    first.push('Old reply');
    first.finish();
  });
  await fireEvent.press(screen.getByLabelText('Clear chat'));
  const second = controlledStream();
  mockSession.apiStream.mockResolvedValueOnce(second.stream);
  await sendMessage('New');
  await act(async () => {
    second.push('New reply');
    second.finish();
  });
  // Sending closes the Undo toast, so the old conversation cannot replace the new one.
  expect(screen.queryByText('Undo')).toBeNull();
  expect(screen.getByText('New reply')).toBeTruthy();
  expect(screen.queryByText('Old reply')).toBeNull();
});

test('a reply that fails after some text keeps the text, marked, and offers Retry', async () => {
  mockSession.apiStream.mockResolvedValueOnce(
    (async function* () {
      yield line({ type: 'delta', text: 'Half an answer' });
      yield line({ type: 'error', code: 'provider_error' });
    })()
  );
  await renderChat();
  await sendMessage('Hello');
  expect(screen.getByText('Half an answer')).toBeTruthy();
  expect(screen.getByText('Cut off before the end')).toBeTruthy();
  expect(screen.getByTestId('chat-status').props.children).toBe(
    'The reply could not finish. Try again. The text so far stays. Retry to write the reply again, or send a new message.'
  );
  expect(screen.getByLabelText('Message').props.value).toBe('');

  mockSession.apiStream.mockResolvedValueOnce(controlledStream().stream);
  await fireEvent.press(screen.getByText('Retry'));
  expect(mockSession.apiStream).toHaveBeenLastCalledWith(
    '/api/ai/chat',
    expect.objectContaining({ body: { messages: [{ role: 'user', content: 'Hello' }] } })
  );
});

test('the message box counts against the room left, and a full conversation turns Send off', async () => {
  const reply = controlledStream();
  mockSession.apiStream.mockResolvedValueOnce(reply.stream);
  await renderChat();
  await sendMessage('x'.repeat(8000));
  await act(async () => {
    reply.push('y'.repeat(6000));
    reply.finish();
  });
  // 14000 characters used: a message under the 8000 limit can still be too long for the conversation.
  await fireEvent.changeText(screen.getByLabelText('Message'), 'z'.repeat(2500));
  expect(screen.getByText('This conversation has room for 2000 more characters. Shorten the message, or clear the chat.')).toBeTruthy();
  expect(screen.getByText('2500 / 2000')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Send'));
  expect(mockSession.apiStream).toHaveBeenCalledTimes(1);

  // A message that fits goes out.
  const last = controlledStream();
  mockSession.apiStream.mockResolvedValueOnce(last.stream);
  await sendMessage('z'.repeat(1000));
  await act(async () => {
    last.push('w'.repeat(1000));
    last.finish();
  });
  // Now no characters are left: the page says so before the person tries, and Send is off.
  expect(screen.getByTestId('chat-room').props.children).toBe('This conversation is full. Clear the chat to start a new one.');
  await fireEvent.changeText(screen.getByLabelText('Message'), 'One more');
  // One message says so: the box adds no error and no count of its own.
  expect(screen.queryByText(/room for 0 more characters/)).toBeNull();
  expect(screen.queryByText('8 / 0')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Send'));
  expect(mockSession.apiStream).toHaveBeenCalledTimes(2);
});

test('the conversation stays while the person visits other signed-in pages, and only in memory', async () => {
  const reply = controlledStream();
  mockSession.apiStream.mockResolvedValueOnce(reply.stream);
  const page = (
    <SessionMemoryProvider>
      <ToastProvider>
        <ChatScreen />
      </ToastProvider>
    </SessionMemoryProvider>
  );
  const { rerender } = await render(page);
  await sendMessage('Remember me');
  await act(async () => {
    reply.push('I will, while you are signed in.');
    reply.finish();
  });
  await fireEvent.changeText(screen.getByLabelText('Message'), 'Half typed');
  // Another page replaces the chat screen, as a tab switch does. The memory provider (the AppShell) stays.
  await rerender(
    <SessionMemoryProvider>
      <ToastProvider>
        <></>
      </ToastProvider>
    </SessionMemoryProvider>
  );
  expect(screen.queryByText('Remember me')).toBeNull();
  await rerender(page);
  expect(screen.getByText('Remember me')).toBeTruthy();
  expect(screen.getByText('I will, while you are signed in.')).toBeTruthy();
  expect(screen.getByLabelText('Message').props.value).toBe('Half typed');
});

test('leaving the page during a reply keeps the text so far as a stopped reply', async () => {
  const reply = controlledStream();
  mockSession.apiStream.mockImplementationOnce(async (_path: string, init: { signal: AbortSignal }) => {
    init.signal.addEventListener('abort', () => reply.finish());
    return reply.stream;
  });
  const page = (
    <SessionMemoryProvider>
      <ToastProvider>
        <ChatScreen />
      </ToastProvider>
    </SessionMemoryProvider>
  );
  const away = (
    <SessionMemoryProvider>
      <ToastProvider>
        <></>
      </ToastProvider>
    </SessionMemoryProvider>
  );
  const { rerender } = await render(page);
  await sendMessage('Long question');
  await act(async () => reply.push('The start'));
  await rerender(away);
  await rerender(page);
  expect(screen.getByText('The start')).toBeTruthy();
  expect(screen.getByText('Stopped before the end')).toBeTruthy();
  expect(screen.getByText('Retry')).toBeTruthy();
  expect(screen.getByTestId('chat-status').props.children).toBe(
    'Reply stopped when you left the page. Send a new message, or Retry to write it again.'
  );
});

test('a long conversation warns before it reaches the limit', async () => {
  const reply = controlledStream();
  mockSession.apiStream.mockResolvedValueOnce(reply.stream);
  await renderChat();
  // The live region is always there, empty until the conversation nears a limit.
  expect(screen.getByTestId('chat-room').props.children).toBe('');
  await sendMessage('x'.repeat(7000));
  await act(async () => {
    reply.push('y'.repeat(5000));
    reply.finish();
  });
  expect(screen.getByTestId('chat-room').props.children).toBe(
    'This conversation is nearly full: room for about 11 more questions or 4000 characters. Clear the chat to start a new one.'
  );
});

test('a reply in Markdown shows lists and bold as structure, never as markup', async () => {
  expect(parseReply('Intro **bold** end\n\n- one\n2. two\n## Head')).toEqual([
    {
      kind: 'paragraph',
      spans: [
        { text: 'Intro ', bold: false },
        { text: 'bold', bold: true },
        { text: ' end', bold: false },
      ],
    },
    { kind: 'item', marker: '•', spans: [{ text: 'one', bold: false }] },
    { kind: 'item', marker: '2.', spans: [{ text: 'two', bold: false }] },
    { kind: 'heading', spans: [{ text: 'Head', bold: false }] },
  ]);
  // An unclosed marker (a reply still streaming) stays as typed. HTML stays text.
  expect(parseReply('a **b')).toEqual([{ kind: 'paragraph', spans: [{ text: 'a **b', bold: false }] }]);
  expect(parseReply('<b>x</b>')).toEqual([{ kind: 'paragraph', spans: [{ text: '<b>x</b>', bold: false }] }]);
  // Code: inline runs and fenced blocks. Inside code, ** is text. An unclosed fence runs to the end.
  expect(parseReply('Run `npm **test**` now\n```\nconst a = 1;\n```\ntail')).toEqual([
    {
      kind: 'paragraph',
      spans: [
        { text: 'Run ', bold: false },
        { text: 'npm **test**', bold: false, code: true },
        { text: ' now', bold: false },
      ],
    },
    { kind: 'code', text: 'const a = 1;' },
    { kind: 'paragraph', spans: [{ text: 'tail', bold: false }] },
  ]);
  expect(parseReply('```\nstill streaming')).toEqual([{ kind: 'code', text: 'still streaming' }]);

  const reply = controlledStream();
  mockSession.apiStream.mockResolvedValueOnce(reply.stream);
  await renderChat();
  await sendMessage('List');
  await act(async () => {
    reply.push('- **Water** the plants');
    reply.finish();
  });
  expect(screen.getByText('Water')).toBeTruthy();
  expect(screen.queryByText(/\*\*/)).toBeNull();
});

test('a usage limit shows a plain message and puts the message back', async () => {
  const { ApiError } = jest.requireActual('@/session');
  mockSession.apiStream.mockRejectedValueOnce(new ApiError(429, 'usage_limit'));
  await renderChat();
  await sendMessage('Hello');
  expect(screen.getByTestId('chat-status').props.children).toBe('Usage limit reached. Try again later. Your message is back in the box.');
  // Retry is only for a stopped reply. The message is back in the box.
  expect(screen.queryByText('Retry')).toBeNull();
  expect(screen.getByLabelText('Message').props.value).toBe('Hello');
  // There is no conversation to clear.
  expect(screen.queryByLabelText('Clear chat')).toBeNull();
});

// The pages and the memory a page switch keeps, for the tests below.
const inMemory = (child: React.ReactNode) => (
  <SessionMemoryProvider>
    <ToastProvider>{child}</ToastProvider>
  </SessionMemoryProvider>
);

test('the page shows no Item draft and never calls the Items API', async () => {
  const reply = controlledStream();
  mockSession.apiStream.mockResolvedValueOnce(reply.stream);
  await renderChat();
  await sendMessage('Hello');
  await act(async () => {
    reply.push('Hi');
    reply.finish();
  });
  expect(screen.queryByText(/Draft sample Item|Create this Item/)).toBeNull();
  expect(screen.queryByTestId('chat-draft-preview')).toBeNull();
  // The page reads replies through apiStream on /api/ai/chat only, and writes nothing through apiFetch.
  expect(mockSession.apiStream.mock.calls.map(([path]) => path)).toEqual(['/api/ai/chat']);
  expect(mockSession.apiFetch).not.toHaveBeenCalled();
});

test('another account never sees the conversation kept for the first', async () => {
  const reply = controlledStream();
  mockSession.apiStream.mockResolvedValueOnce(reply.stream);
  const { rerender } = await render(inMemory(<ChatScreen />));
  await sendMessage('Private question');
  await act(async () => {
    reply.push('Private answer');
    reply.finish();
  });
  // The account changes while the page stays on screen; the memory provider stays too.
  mockSession.email = 'other@example.com';
  try {
    await rerender(inMemory(<ChatScreen />));
    expect(screen.queryByText('Private question')).toBeNull();
    expect(screen.queryByText('Private answer')).toBeNull();
    expect(screen.getByTestId('chat-greeting')).toBeTruthy();
  } finally {
    mockSession.email = 'demo@example.com';
  }
});

test.each([
  [401, 'not_authenticated'],
  [403, 'not_allowed'],
])('a %i %s reply ends the session, so the page drops the conversation', async (status, detail) => {
  const { ApiError } = jest.requireActual('@/session');
  const reply = controlledStream();
  mockSession.apiStream.mockResolvedValueOnce(reply.stream);
  await renderChat();
  await sendMessage('First');
  await act(async () => {
    reply.push('Answer');
    reply.finish();
  });
  mockSession.apiStream.mockRejectedValueOnce(new ApiError(status, detail));
  await sendMessage('Second');
  expect(screen.queryByText('First')).toBeNull();
  expect(screen.queryByText('Answer')).toBeNull();
  expect(screen.getByTestId('chat-status').props.children).toBe('Sign in again to continue.');
});

test('a 403 that leaves the person signed in keeps the conversation and puts the message back', async () => {
  const { ApiError } = jest.requireActual('@/session');
  const reply = controlledStream();
  mockSession.apiStream.mockResolvedValueOnce(reply.stream);
  await renderChat();
  await sendMessage('First');
  await act(async () => {
    reply.push('Answer');
    reply.finish();
  });
  mockSession.apiStream.mockRejectedValueOnce(new ApiError(403, 'csrf_failed'));
  await sendMessage('Second');
  expect(within(screen.getByTestId('chat-conversation')).getByText('First')).toBeTruthy();
  expect(screen.getByText('Answer')).toBeTruthy();
  expect(screen.getByLabelText('Message').props.value).toBe('Second');
  expect(screen.getByTestId('chat-status').props.children).toBe(
    'The app refused this request. Try again. Your message is back in the box.'
  );
});

test('a Retry that brings no text gives back the earlier reply and keeps what the person typed', async () => {
  mockSession.apiStream.mockResolvedValueOnce(
    (async function* () {
      yield line({ type: 'delta', text: 'Half an answer' });
      yield line({ type: 'error', code: 'provider_error' });
    })()
  );
  await renderChat();
  await sendMessage('Hello');
  await fireEvent.changeText(screen.getByLabelText('Message'), 'Typed meanwhile');
  mockSession.apiStream.mockResolvedValueOnce(
    (async function* () {
      yield line({ type: 'error', code: 'provider_error' });
    })()
  );
  await fireEvent.press(screen.getByText('Retry'));
  expect(screen.getByText('Half an answer')).toBeTruthy();
  expect(screen.getByText('Cut off before the end')).toBeTruthy();
  expect(screen.getByText('Retry')).toBeTruthy();
  expect(screen.getByLabelText('Message').props.value).toBe('Typed meanwhile');
  expect(screen.getByTestId('chat-status').props.children).toBe(
    'The reply could not finish. Try again. The earlier reply stays. Retry to write it again, or send a new message.'
  );
});

test('leaving during a Retry that brought no text keeps the earlier reply and what the person typed', async () => {
  mockSession.apiStream.mockResolvedValueOnce(
    (async function* () {
      yield line({ type: 'delta', text: 'Half an answer' });
      yield line({ type: 'error', code: 'provider_error' });
    })()
  );
  const { rerender } = await render(inMemory(<ChatScreen />));
  await sendMessage('Hello');
  await fireEvent.changeText(screen.getByLabelText('Message'), 'Typed meanwhile');
  const slow = controlledStream();
  mockSession.apiStream.mockImplementationOnce(async (_path: string, init: { signal: AbortSignal }) => {
    init.signal.addEventListener('abort', () => slow.finish());
    return slow.stream;
  });
  await fireEvent.press(screen.getByText('Retry'));
  await rerender(inMemory(<></>));
  await rerender(inMemory(<ChatScreen />));
  expect(screen.getByText('Half an answer')).toBeTruthy();
  expect(screen.getByText('Cut off before the end')).toBeTruthy();
  expect(screen.getByText('Retry')).toBeTruthy();
  expect(screen.getByLabelText('Message').props.value).toBe('Typed meanwhile');
  expect(screen.getByTestId('chat-status').props.children).toBe(
    'Reply stopped when you left the page. The earlier reply stays. Retry to write it again, or send a new message.'
  );
});

test('leaving the page before any reply text puts the message back in the box', async () => {
  const reply = controlledStream();
  mockSession.apiStream.mockImplementationOnce(async (_path: string, init: { signal: AbortSignal }) => {
    init.signal.addEventListener('abort', () => reply.finish());
    return reply.stream;
  });
  const { rerender } = await render(inMemory(<ChatScreen />));
  await sendMessage('Unanswered');
  await rerender(inMemory(<></>));
  await rerender(inMemory(<ChatScreen />));
  expect(screen.getByLabelText('Message').props.value).toBe('Unanswered');
  expect(screen.queryByTestId('chat-conversation')).toBeNull();
  expect(screen.getByTestId('chat-status').props.children).toBe('Reply stopped when you left the page. Your message is back in the box.');
});

test('a one-line code span with three backticks stays text, not an open code block', () => {
  expect(parseReply('```x``` and more')).toEqual([{ kind: 'paragraph', spans: [{ text: '```x``` and more', bold: false }] }]);
});

/** A finished reply stream with this text. */
const replyStream = (text: string) =>
  (async function* () {
    yield line({ type: 'delta', text }) + line({ type: 'done' });
  })();
/** Watch announcements from this point on. The React Native mock keeps calls from earlier tests. */
const spyAnnounce = () => {
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  announce.mockClear();
  return announce;
};
/** What the screen reader hears when a reply with this text ends, on this platform. */
const readOut = (words: string) => (Platform.OS === 'ios' ? `Assistant: ${words} Reply complete.` : `Assistant: ${words}`);

test('a screen reader hears the reply as text, without the Markdown marks', () => {
  expect(speakable('# Plan\n**Bold** and `code`\n- one\n2. two\n```\nx = 1\n```')).toBe('Plan\nBold and code\none\n2. two\nx = 1');
});

test('a finished reply is read out once, as plain text, not only "Reply complete."', async () => {
  const announce = spyAnnounce();
  mockSession.apiStream.mockResolvedValueOnce(replyStream('**Bold** answer'));
  await renderChat();
  await sendMessage('Hello');
  expect(announce).toHaveBeenCalledWith(readOut('Bold answer'));
  expect(announce.mock.calls.filter(([text]) => text.startsWith('Assistant:'))).toHaveLength(1);
  announce.mockRestore();
});

test('the same reply text after a new message is read out again', async () => {
  const announce = spyAnnounce();
  mockSession.apiStream.mockResolvedValueOnce(replyStream('Same')).mockResolvedValueOnce(replyStream('Same'));
  await renderChat();
  await sendMessage('One');
  await sendMessage('Two');
  expect(announce.mock.calls.filter(([text]) => text === readOut('Same'))).toHaveLength(2);
  announce.mockRestore();
});

test('a stopped reply reads out the text so far', async () => {
  const announce = spyAnnounce();
  const reply = controlledStream();
  mockSession.apiStream.mockImplementationOnce(async (_path: string, init: { signal: AbortSignal }) => {
    init.signal.addEventListener('abort', () => reply.finish());
    return reply.stream;
  });
  await renderChat();
  await sendMessage('Hello');
  await act(async () => reply.push('Partial'));
  await fireEvent.press(screen.getByLabelText('Stop'));
  const heard = Platform.OS === 'ios' ? 'Assistant: Partial Reply stopped. Send a new message, or Retry to write it again.' : 'Assistant: Partial';
  expect(announce).toHaveBeenCalledWith(heard);
  announce.mockRestore();
});

test('a return to the page does not read the last reply again', async () => {
  const announce = spyAnnounce();
  mockSession.apiStream.mockResolvedValueOnce(replyStream('Kept answer'));
  const { rerender } = await render(inMemory(<ChatScreen />));
  await sendMessage('Hello');
  await rerender(inMemory(<></>));
  announce.mockClear();
  await rerender(inMemory(<ChatScreen />));
  expect(screen.getByText('Kept answer')).toBeTruthy();
  expect(announce).not.toHaveBeenCalled();
  announce.mockRestore();
});

test('Copy copies a finished reply as written and says so; there is no Copy while it is written', async () => {
  mockSetString.mockReset().mockResolvedValue(true);
  const reply = controlledStream();
  mockSession.apiStream.mockResolvedValueOnce(reply.stream);
  await renderChat();
  await sendMessage('Hello');
  await act(async () => reply.push('**Bold** answer'));
  expect(screen.queryByLabelText('Copy reply')).toBeNull();
  await act(async () => reply.finish());
  // The person's own message has no Copy: only replies do.
  expect(screen.getAllByLabelText('Copy reply')).toHaveLength(1);
  await fireEvent.press(screen.getByLabelText('Copy reply'));
  expect(mockSetString).toHaveBeenCalledWith('**Bold** answer');
  expect(screen.getByText('Reply copied.')).toBeTruthy();
});

describe('the phone keyboard', () => {
  type Listener = (event: { endCoordinates: { screenY: number } }) => void;
  const ios = Platform.OS === 'ios';
  const listeners: Record<string, Listener> = {};
  const scrollToEnd = jest.fn();
  // The page in the window: 100 px of header above it, and it ends at 700, above the tab bar.
  let frame = { y: 100, height: 600 };

  beforeEach(() => {
    frame = { y: 100, height: 600 };
    scrollToEnd.mockReset();
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, listener: Listener) => {
      listeners[name] = listener;
      return { remove: () => delete listeners[name] };
    }) as never);
    // The jest preset mocks these native methods on the prototype.
    jest.spyOn(ScrollView.prototype as never, 'scrollToEnd' as never).mockImplementation(scrollToEnd as never);
    jest.spyOn(View.prototype as never, 'measureInWindow' as never).mockImplementation(((done: (...at: number[]) => void) =>
      done(0, frame.y, 390, frame.height)) as never);
  });
  afterEach(() => jest.restoreAllMocks());

  const layout = (node: object, y: number, height: number) =>
    fireEvent(node as never, 'layout', { nativeEvent: { layout: { x: 0, y, width: 390, height } } });
  const page = () => screen.getByTestId('chat-page');
  /** How far the page lifts its message box: the padding under it. */
  const lift = () => StyleSheet.flatten(page().props.style)?.paddingBottom ?? 0;
  const show = (screenY: number) => act(async () => listeners[ios ? 'keyboardWillShow' : 'keyboardDidShow']?.({ endCoordinates: { screenY } }));
  const hide = () => act(async () => listeners[ios ? 'keyboardWillHide' : 'keyboardDidHide']?.({ endCoordinates: { screenY: 844 } }));
  test('an open keyboard lifts the message box onto it, and closing puts it back', async () => {
    await renderChat();
    await layout(page(), 0, frame.height);
    expect(lift()).toBe(0);
    // The keyboard top is at 400; the page ends at 700, so 300 px are covered.
    await show(400);
    expect(lift()).toBe(300);
    // Another event for the same keyboard changes nothing.
    await show(400);
    expect(lift()).toBe(300);
    await hide();
    expect(lift()).toBe(0);
  });

  test('a window that already shrinks for the keyboard gets no lift', async () => {
    frame = { y: 100, height: 300 };
    await renderChat();
    await show(400);
    expect(lift()).toBe(0);
  });

  test('a page that changes size with the keyboard open is measured again', async () => {
    await renderChat();
    await show(400);
    expect(lift()).toBe(300);
    // A rotation or a split view: the page now ends at 600.
    frame = { y: 100, height: 500 };
    await layout(page(), 0, 500);
    expect(lift()).toBe(200);
  });

  test('the conversation keeps its end in view, unless the person scrolled up to read', async () => {
    mockSession.apiStream.mockResolvedValueOnce(replyStream('Answer'));
    await renderChat();
    await sendMessage('Hello');
    const scroll = screen.getByTestId('chat-scroll');
    // The keyboard makes the conversation shorter: its end stays in view.
    scrollToEnd.mockReset();
    await layout(scroll, 0, 300);
    expect(scrollToEnd).toHaveBeenCalledWith({ animated: false });
    // A scroll event that is not the person's (the page's own scroll, late on Android) does not stop the follow.
    await fireEvent.scroll(scroll, {
      nativeEvent: { contentOffset: { x: 0, y: 0 }, contentSize: { width: 390, height: 2000 }, layoutMeasurement: { width: 390, height: 300 } },
    });
    scrollToEnd.mockReset();
    await fireEvent(scroll, 'contentSizeChange', 390, 2050);
    expect(scrollToEnd).toHaveBeenCalled();
    // The person drags up to read an earlier turn. A layout or a new reply no longer moves the conversation, while
    // the drag goes on or after it ends there.
    await fireEvent(scroll, 'scrollBeginDrag');
    scrollToEnd.mockReset();
    await fireEvent(scroll, 'contentSizeChange', 390, 2060);
    expect(scrollToEnd).not.toHaveBeenCalled();
    await fireEvent(scroll, 'momentumScrollEnd', {
      nativeEvent: { contentOffset: { x: 0, y: 0 }, contentSize: { width: 390, height: 2060 }, layoutMeasurement: { width: 390, height: 300 } },
    });
    await layout(scroll, 0, 280);
    await fireEvent(scroll, 'contentSizeChange', 390, 2100);
    expect(scrollToEnd).not.toHaveBeenCalled();
    // A drag back to the end follows again.
    await fireEvent(scroll, 'scrollBeginDrag');
    await fireEvent(scroll, 'scrollEndDrag', {
      nativeEvent: { contentOffset: { x: 0, y: 1800 }, contentSize: { width: 390, height: 2100 }, layoutMeasurement: { width: 390, height: 280 } },
    });
    await fireEvent(scroll, 'contentSizeChange', 390, 2200);
    expect(scrollToEnd).toHaveBeenCalled();
  });

  test('a page that leaves with the keyboard open measures nothing afterwards', async () => {
    const view = await renderChat();
    await show(400);
    await view.unmount();
    const measure = jest.mocked(View.prototype.measureInWindow as never as jest.Mock);
    measure.mockClear();
    await show(400);
    expect(measure).not.toHaveBeenCalled();
  });
});

describe('the three layouts', () => {
  const PHOTO = { source: 1, alt: 'A fjord at noon' };
  // The band photo comes from the active theme; the spotlight tests set one, then put the theme back.
  let had: PropertyDescriptor | undefined;
  beforeEach(() => {
    had = Object.getOwnPropertyDescriptor(theme, 'photos');
  });
  afterEach(() => {
    if (had) Object.defineProperty(theme, 'photos', had);
    else delete (theme as { photos?: unknown }).photos;
  });
  const withBand = (band: typeof PHOTO | undefined) =>
    Object.defineProperty(theme, 'photos', { value: band ? { band } : {}, configurable: true, writable: true });
  const renderIn = (composition: ChatComposition) =>
    render(
      <ToastProvider>
        <ChatScreen composition={composition} />
      </ToastProvider>
    );

  test.each(['thread', 'document', 'spotlight'] as const)('%s: a greeting, starters, a labeled box, then the conversation', async (composition) => {
    withBand(PHOTO);
    mockSession.apiStream.mockResolvedValueOnce(replyStream('An answer'));
    await renderIn(composition);
    expect(screen.getByTestId('chat-greeting')).toBeTruthy();
    expect(screen.getByText(STARTERS[1])).toBeTruthy();
    // The box has no visible label: its name is for screen readers, and Send sits inside it.
    expect(screen.getByLabelText('Message')).toBeTruthy();
    expect(screen.queryByText('Message')).toBeNull();
    expect(within(screen.getByTestId('chat-field')).getByLabelText('Send')).toBeTruthy();
    await sendMessage('Hello');
    expect(screen.queryByTestId('chat-greeting')).toBeNull();
    expect(within(screen.getByTestId('chat-conversation')).getByText('An answer')).toBeTruthy();
    expect(screen.getByLabelText('Clear chat')).toBeTruthy();
    expect(screen.getByLabelText('Copy reply')).toBeTruthy();
  });

  test('the thread layout names the assistant in its header', async () => {
    await renderIn('thread');
    expect(screen.getByText('Hi, how can I help?')).toBeTruthy();
    expect(screen.getByText('Assistant')).toBeTruthy();
  });

  test('the document layout lists the starters and notes that replies can be wrong', async () => {
    await renderIn('document');
    expect(screen.getByText('What should we work on?')).toBeTruthy();
    expect(screen.getByLabelText('Suggestions')).toBeTruthy();
    expect(screen.getByText('Replies come from an AI model and can be wrong.')).toBeTruthy();
  });

  test('the spotlight layout opens with the theme photo, labeled as a demo image', async () => {
    withBand(PHOTO);
    await renderIn('spotlight');
    expect(screen.getByText('Ask the assistant')).toBeTruthy();
    expect(screen.getByLabelText(`Demo image: ${PHOTO.alt}`)).toBeTruthy();
  });

  test('the spotlight layout falls back to the thread layout when the theme has no band photo', async () => {
    withBand(undefined);
    await renderIn('spotlight');
    expect(screen.queryByText('Ask the assistant')).toBeNull();
    expect(screen.getByText('Hi, how can I help?')).toBeTruthy();
  });
});

test('a copy the device refuses says so', async () => {
  mockSetString.mockReset().mockRejectedValue(new Error('denied'));
  mockSession.apiStream.mockResolvedValueOnce(replyStream('Answer'));
  await renderChat();
  await sendMessage('Hello');
  await fireEvent.press(screen.getByLabelText('Copy reply'));
  expect(screen.getByText('The reply could not be copied.')).toBeTruthy();
});
