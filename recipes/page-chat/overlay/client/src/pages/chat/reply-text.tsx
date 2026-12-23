// Reply text: live models often answer in Markdown. This shows the common parts as structure (paragraphs,
// bullet and numbered lists, headings, **bold**, `code`, and ``` code blocks) with plain React Native Text.
// It never renders HTML, links, or images, so a reply cannot inject markup. Anything else shows as the
// characters the model sent.
import * as React from 'react';
import { Platform, ScrollView, View } from 'react-native';

import { FOCUS_RING } from '@/components/ui/components/focus';
import { Text } from '@/components/ui/components/text';
import { cn } from '@/lib/utils';

export type Span = { text: string; bold: boolean; code?: boolean };
export type Block =
  | { kind: 'paragraph'; spans: Span[] }
  | { kind: 'heading'; spans: Span[] }
  | { kind: 'item'; marker: string; spans: Span[] }
  | { kind: 'code'; text: string };

/**
 * Split `**bold**` and `` `code` `` runs. A marker with no closing pair (a reply still streaming) stays as
 * typed. Inside code, `**` is text.
 */
export function parseSpans(text: string): Span[] {
  const spans: Span[] = [];
  let plain = '';
  let bold = false;
  const flush = () => {
    if (plain) spans.push({ text: plain, bold });
    plain = '';
  };
  let i = 0;
  while (i < text.length) {
    if (text.startsWith('``', i)) {
      // A run of two or more backticks is not a code marker here. It shows as typed.
      while (text[i] === '`') {
        plain += '`';
        i += 1;
      }
      continue;
    }
    if (text[i] === '`') {
      const end = text.indexOf('`', i + 1);
      if (end > i + 1) {
        flush();
        spans.push({ text: text.slice(i + 1, end), bold, code: true });
        i = end + 1;
        continue;
      }
    } else if (text.startsWith('**', i) && (bold || text.indexOf('**', i + 2) > i + 2)) {
      // Open only when a closing pair follows; close whenever bold is open.
      flush();
      bold = !bold;
      i += 2;
      continue;
    }
    plain += text[i];
    i += 1;
  }
  flush();
  return spans;
}

/** Group reply lines into blocks. Blank lines end a paragraph; list and heading lines are their own blocks. */
export function parseReply(text: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', spans: parseSpans(paragraph.join('\n')) });
    paragraph = [];
  };
  // Lines inside a ``` fence, or null outside one. An unclosed fence (a reply still streaming) runs to the end.
  let code: string[] | null = null;
  for (const line of text.split('\n')) {
    // A fence line is ``` with an optional language name. A line such as ```x``` is text, not a fence.
    if (/^\s*```[^`]*$/.test(line)) {
      if (code) {
        blocks.push({ kind: 'code', text: code.join('\n') });
        code = null;
      } else {
        flush();
        code = [];
      }
      continue;
    }
    if (code) {
      code.push(line);
      continue;
    }
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\s*(\d{1,3})[.)]\s+(.*)$/.exec(line);
    const heading = /^\s{0,3}#{1,6}\s+(.*)$/.exec(line);
    if (!line.trim()) {
      flush();
    } else if (bullet) {
      flush();
      blocks.push({ kind: 'item', marker: '•', spans: parseSpans(bullet[1] ?? '') });
    } else if (numbered) {
      flush();
      blocks.push({ kind: 'item', marker: `${numbered[1]}.`, spans: parseSpans(numbered[2] ?? '') });
    } else if (heading) {
      flush();
      blocks.push({ kind: 'heading', spans: parseSpans(heading[1] ?? '') });
    } else {
      paragraph.push(line);
    }
  }
  flush();
  if (code) blocks.push({ kind: 'code', text: code.join('\n') });
  return blocks;
}

/**
 * The reply as a screen reader should hear it: the same words the page shows, without the Markdown marks
 * (`**`, backticks, fences, `#`). List items keep their number; a bullet becomes a new line. A code block is
 * read as written.
 */
export function speakable(text: string): string {
  return parseReply(text)
    .map((block) => {
      if (block.kind === 'code') return block.text;
      const words = block.spans.map((span) => span.text).join('');
      return block.kind === 'item' && block.marker !== '•' ? `${block.marker} ${words}` : words;
    })
    .join('\n');
}

/**
 * The mark at the end of a reply that is still being written. Screen readers skip it: the status line says that
 * the assistant is replying.
 */
function Caret() {
  return (
    <Text aria-hidden importantForAccessibility="no" className="text-accent">
      {' ▍'}
    </Text>
  );
}

function Spans({ spans, className, caret = false }: { spans: Span[]; className?: string; caret?: boolean }) {
  return (
    <Text selectable className={className}>
      {spans.map((span, index) =>
        span.code ? (
          // A relative size on the web only: native text has no em unit, so it keeps the line's size.
          <Text key={index} className={cn('font-mono web:text-[0.92em]', span.bold && 'font-semibold')}>
            {span.text}
          </Text>
        ) : span.bold ? (
          <Text key={index} className="font-semibold">
            {span.text}
          </Text>
        ) : (
          span.text
        )
      )}
      {caret ? <Caret /> : null}
    </Text>
  );
}

/**
 * A reply, laid out from its text. `className` sets the text color and size. `caret` marks the end of a reply
 * that is still being written; a reply that ends in a code block shows the caret on a line of its own.
 */
export function ReplyText({ text, className, caret = false }: { text: string; className?: string; caret?: boolean }) {
  const blocks = parseReply(text);
  const last = blocks.length - 1;
  const caretLine = caret && blocks[last]?.kind === 'code';
  return (
    <View className="gap-2">
      {blocks.map((block, index) =>
        block.kind === 'item' ? (
          <View key={index} className="flex-row gap-2">
            {/* A bullet is decoration; a number tells the order, so screen readers keep it. */}
            <Text className={cn(className, 'min-w-4')} aria-hidden={block.marker === '•'}>
              {block.marker}
            </Text>
            <Spans spans={block.spans} caret={caret && index === last} className={cn(className, 'flex-1')} />
          </View>
        ) : block.kind === 'code' ? (
          // A code block keeps its lines and scrolls sideways instead of wrapping. On the web the scroller
          // takes keyboard focus (Safari does not focus a scroller by itself) and is named as a region.
          <ScrollView
            key={index}
            horizontal
            className={cn('rounded-md border border-border bg-sunken', FOCUS_RING)}
            {...Platform.select({ web: { tabIndex: 0, role: 'region' as const, 'aria-label': 'Code, scrolls sideways' }, default: {} })}>
            <Text selectable className={cn(className, 'p-3 font-mono text-sm leading-normal')}>
              {block.text}
            </Text>
          </ScrollView>
        ) : (
          <Spans
            key={index}
            spans={block.spans}
            caret={caret && index === last}
            className={cn(className, block.kind === 'heading' && 'font-semibold')}
          />
        )
      )}
      {caretLine ? (
        <Text className={className}>
          <Caret />
        </Text>
      ) : null}
    </View>
  );
}
