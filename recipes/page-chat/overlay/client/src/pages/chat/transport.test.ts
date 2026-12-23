import { ApiError } from '@/session';

import { ChatError, conversationProblem, LIMITS, NDJSON, streamChat, type ChatMessage } from './transport';

/** An apiStream stand-in that yields the given chunks, as the host session does after its checks pass. */
function streamOf(chunks: string[]) {
  return jest.fn(async () =>
    (async function* () {
      for (const chunk of chunks) yield chunk;
    })()
  );
}

const line = (event: object) => `${JSON.stringify(event)}\n`;
const HELLO: ChatMessage[] = [{ role: 'user', content: 'Hello' }];

test('sends the conversation as NDJSON through the host session and reads deltas split across chunks', async () => {
  const body = line({ type: 'delta', text: 'Hi ' }) + line({ type: 'delta', text: 'there' }) + line({ type: 'done' });
  const apiStream = streamOf([body.slice(0, 9), body.slice(9, 30), body.slice(30)]);
  const signal = new AbortController().signal;
  const seen: string[] = [];
  await streamChat(apiStream, HELLO, signal, (text) => seen.push(text));
  expect(seen).toEqual(['Hi ', 'there']);
  expect(apiStream).toHaveBeenCalledWith('/api/ai/chat', { method: 'POST', body: { messages: HELLO }, accept: NDJSON, signal });
});

test.each([
  ['an error event', [line({ type: 'error', code: 'provider_error' })], 'The reply could not finish. Try again.'],
  ['a stream with no done event', [line({ type: 'delta', text: 'Hi' })], 'The reply was cut off.'],
  ['a line that is not JSON', ['{not json\n'], 'The assistant sent a reply this page cannot read.'],
  ['an unknown event', [line({ type: 'tool_call', name: 'x' })], 'The assistant sent a reply this page cannot read.'],
  ['a JSON null line', ['null\n'], 'The assistant sent a reply this page cannot read.'],
  ['a JSON list line', ['[]\n'], 'The assistant sent a reply this page cannot read.'],
  ['a JSON number line', ['7\n'], 'The assistant sent a reply this page cannot read.'],
  ['a reply over the character limit', [line({ type: 'delta', text: 'x'.repeat(LIMITS.replyChars + 1) })], 'The reply was longer than this page allows. Ask for a shorter reply.'],
  ['a reply over the wire limit', ['x'.repeat(LIMITS.wireChars + 1)], 'The reply was longer than this page allows. Ask for a shorter reply.'],
])('rejects %s', async (_name, chunks, message) => {
  await expect(streamChat(streamOf(chunks), HELLO, new AbortController().signal, () => {})).rejects.toThrow(new ChatError(message));
});

// Only a 401 and a 403 not_allowed end the host session (both host adapters); other refusals leave the
// person signed in, so the page must not drop their conversation for them.
test.each([
  [429, undefined, 'Usage limit reached. Try again later.', false],
  [401, 'not_authenticated', 'Sign in again to continue.', true],
  [403, 'not_allowed', 'Sign in again to continue.', true],
  [403, 'csrf_failed', 'The app refused this request. Try again.', false],
  [403, 'browser_session_required', 'The app refused this request. Try again.', false],
  [403, 'native_route_not_allowed', 'Chat is not set up for the phone app yet.', false],
  [200, 'unexpected_content_type', 'The assistant sent a reply this page cannot read.', false],
  [503, 'ai_unavailable', 'The assistant is unavailable. Try again later.', false],
])('a refused request with status %s %s reads as a plain message', async (status, detail, message, signedOut) => {
  const apiStream = jest.fn(async () => {
    throw new ApiError(status, detail);
  });
  const error = await streamChat(apiStream, HELLO, new AbortController().signal, () => {}).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ChatError);
  expect((error as ChatError).message).toBe(message);
  expect((error as ChatError).status).toBe(status);
  expect((error as ChatError).signedOut).toBe(signedOut);
});

test('an aborted request keeps its abort error, so the page can tell Stop from a failure', async () => {
  const controller = new AbortController();
  const abort = new Error('aborted');
  const apiStream = jest.fn(async () => {
    controller.abort();
    throw abort;
  });
  await expect(streamChat(apiStream, HELLO, controller.signal, () => {})).rejects.toBe(abort);
});

test('a reply that ends after Stop is still a stopped reply', async () => {
  const controller = new AbortController();
  const apiStream = jest.fn(async () =>
    (async function* () {
      yield line({ type: 'delta', text: 'Hi' });
      controller.abort();
      yield line({ type: 'done' });
    })()
  );
  const seen: string[] = [];
  await expect(streamChat(apiStream, HELLO, controller.signal, (text) => seen.push(text))).rejects.toThrow('Reply stopped.');
  expect(seen).toEqual(['Hi']);
});

test('the conversation limits match the server, counting characters as code points', () => {
  const many = Array.from({ length: LIMITS.messages + 1 }, (_, i): ChatMessage => ({ role: i % 2 ? 'assistant' : 'user', content: 'x' }));
  expect(conversationProblem(many)).toMatch(/full/);
  expect(conversationProblem([{ role: 'user', content: 'x'.repeat(LIMITS.messageChars + 1) }])).toMatch(/8000 characters or fewer/);
  const half = 'x'.repeat(LIMITS.messageChars);
  expect(conversationProblem([{ role: 'user', content: half }, { role: 'assistant', content: half }, { role: 'user', content: 'x' }])).toMatch(/full/);
  // Each emoji is two UTF-16 units but one character to the server.
  expect(conversationProblem([{ role: 'user', content: '😀'.repeat(LIMITS.messageChars) }])).toBeNull();
});

// The chat reads text deltas only. An event of another type, such as the item_suggestion event of the removed
// Item draft, is not text the page can show, so the reply fails as unreadable instead of being skipped.
test.each([
  ['an item_suggestion event', { type: 'item_suggestion', suggestion: { title: 'A', description: '' } }],
  ['an unknown event', { type: 'tool_call', name: 'x' }],
])('a chat reply with %s is refused as unreadable', async (_name, event) => {
  const apiStream = streamOf([line({ type: 'delta', text: 'Hi' }), line(event), line({ type: 'done' })]);
  await expect(streamChat(apiStream, HELLO, new AbortController().signal, () => {})).rejects.toThrow(
    'The assistant sent a reply this page cannot read.'
  );
  expect(apiStream).toHaveBeenCalledWith('/api/ai/chat', expect.objectContaining({ method: 'POST', accept: NDJSON }));
});
