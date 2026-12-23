// Chat transport: send the conversation to the app's AI routes and read the reply as it arrives.
// The host session adds the credential: the session cookie and X-CSRF-Token on the web, and the phone app's
// own token on iOS and Android. This file never sees either. The rules and limits match the ai-backend
// API contract (recipes/ai-backend/RECIPE.md, "API contract").
import { ApiError, type Session } from '@/session';

export type ChatMessage = { role: 'user' | 'assistant'; content: string };
type ApiStream = Session['apiStream'];

/** The ai-backend limits. The server checks them too; the page checks first so a person sees why. */
export const LIMITS = {
  /** Messages in one request, the new message included. */
  messages: 24,
  /** Characters in one message. */
  messageChars: 8000,
  /** Characters in all messages of one request. */
  conversationChars: 16000,
  /** Characters in one reply. */
  replyChars: 8000,
  /** Characters on the wire for one reply, events and JSON included. */
  wireChars: 262144,
} as const;

/** The NDJSON media type the AI routes send. */
export const NDJSON = 'application/x-ndjson';

/** A failure with a message a person can read. `status` is the HTTP status when the server refused. */
export class ChatError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    /** True when the host session ends on this reply (a 401, or a 403 `not_allowed`): the page drops its state. */
    readonly signedOut = false,
    /** True when trying again cannot help (a usage limit, or a route the phone app may not call). */
    readonly final = false
  ) {
    super(message);
    this.name = 'ChatError';
  }
}

/** Characters as the server counts them: Unicode code points, not UTF-16 units. */
export const charCount = (text: string) => [...text].length;

/** Why the conversation cannot take `next`, or null when it can. */
export function conversationProblem(next: ChatMessage[]): string | null {
  if (next.length > LIMITS.messages) return 'This conversation is full. Clear it to start a new one.';
  if (next.some((m) => charCount(m.content) > LIMITS.messageChars)) return `Keep a message to ${LIMITS.messageChars} characters or fewer.`;
  if (next.reduce((sum, m) => sum + charCount(m.content), 0) > LIMITS.conversationChars) {
    return 'This conversation is full. Clear it to start a new one.';
  }
  return null;
}

/** Stream a chat reply. `onDelta` gets each piece of text in order. */
export function streamChat(apiStream: ApiStream, messages: ChatMessage[], signal: AbortSignal, onDelta: (text: string) => void) {
  return streamReply(apiStream, '/api/ai/chat', messages, signal, onDelta);
}

/**
 * A message for a refused request, by status. The host session ends on a 401 and on a 403 `not_allowed`, and
 * only those mean "sign in again". Any other 403 (a failed CSRF check, a route the phone app may not call)
 * leaves the person signed in.
 */
export function refusalMessage(error: unknown): ChatError {
  if (error instanceof ChatError) return error;
  if (error instanceof ApiError) {
    if (error.status === 429) return new ChatError('Usage limit reached. Try again later.', 429, false, true);
    if (error.status === 401 || (error.status === 403 && error.detail === 'not_allowed')) {
      return new ChatError('Sign in again to continue.', error.status, true, true);
    }
    // ai-backend sends native_route_not_allowed when the install did not list the AI routes for the phone app.
    if (error.status === 403 && error.detail === 'native_route_not_allowed') {
      return new ChatError('Chat is not set up for the phone app yet.', 403, false, true);
    }
    // A reload would clear the conversation, so the message does not ask for one.
    if (error.status === 403) return new ChatError('The app refused this request. Try again.', 403);
    if (error.detail === 'unexpected_content_type') return new ChatError('The assistant sent a reply this page cannot read.', error.status);
    return new ChatError('The assistant is unavailable. Try again later.', error.status);
  }
  return new ChatError('The reply could not finish. Try again.');
}

async function streamReply(
  apiStream: ApiStream,
  path: '/api/ai/chat',
  messages: ChatMessage[],
  signal: AbortSignal,
  onDelta: (text: string) => void
): Promise<void> {
  let chunks: AsyncIterable<string>;
  try {
    chunks = await apiStream(path, { method: 'POST', body: { messages }, accept: NDJSON, signal });
  } catch (error) {
    if (signal.aborted) throw error;
    throw refusalMessage(error);
  }
  let buffer = '';
  let wire = 0;
  let replyChars = 0;
  // Leaving this loop (done, an error, or a throw) cancels the stream; apiStream guarantees it.
  for await (const chunk of chunks) {
    // Stop wins over text that was already on its way, so a stopped reply never reads as complete.
    if (signal.aborted) throw new ChatError('Reply stopped.');
    wire += chunk.length;
    if (wire > LIMITS.wireChars) throw new ChatError('The reply was longer than this page allows. Ask for a shorter reply.');
    buffer += chunk;
    let end: number;
    while ((end = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      if (!line.trim()) continue;
      let event: { type?: unknown; text?: unknown };
      try {
        event = JSON.parse(line);
      } catch {
        throw new ChatError('The assistant sent a reply this page cannot read.');
      }
      // JSON.parse accepts `null`, numbers, and arrays: each event must be an object.
      if (!event || typeof event !== 'object' || Array.isArray(event)) throw new ChatError('The assistant sent a reply this page cannot read.');
      if (event.type === 'done') return;
      if (event.type === 'error') throw new ChatError('The reply could not finish. Try again.');
      if (event.type !== 'delta' || typeof event.text !== 'string') throw new ChatError('The assistant sent a reply this page cannot read.');
      replyChars += charCount(event.text);
      if (replyChars > LIMITS.replyChars) throw new ChatError('The reply was longer than this page allows. Ask for a shorter reply.');
      onDelta(event.text);
    }
  }
  // The stream ended without a done event: the connection dropped.
  throw new ChatError('The reply was cut off.');
}
