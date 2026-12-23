// A short block of code in the mono font (kit 0.11.0), for example a demo API request beside search results. Pages
// show one only when the theme sets effects.codeSamples. Themes style it with the code, code.label, and code.mark
// slots, for example a dark block for a developer-tools app.
import * as React from 'react';
import { Platform, View } from 'react-native';

import { slot, theme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { Text } from './text';

/** True when the theme asks pages to show code samples. */
export const SHOW_CODE_SAMPLES = theme.skin.effects.codeSamples === true;

/** One line of code: plain text and marked parts (for example the search term), in order. */
export type CodeLine = (string | { mark: string })[];

type CodeBlockProps = {
  /** What the code is, shown above it and read by screen readers, for example "The search as an API request (demo)". */
  label: string;
  lines: CodeLine[];
  className?: string;
};

const LABEL = slot('code.label');
const MARK = slot('code.mark');

/**
 * The caption above the block says what the code is. The code is plain selectable text, so screen readers read it
 * as written. A line wider than the block wraps (no sideways scroll region to reach with the keyboard), and the web
 * keeps its leading spaces.
 */
export function CodeBlock({ label, lines, className }: CodeBlockProps) {
  return (
    <View className={cn('gap-1.5', className)}>
      <Text variant="muted" className="text-xs">
        {label}
      </Text>
      <View className={cn('rounded-md border border-border bg-sunken px-3 py-2.5', slot('code'))}>
        {lines.map((line, i) => (
          <Text
            key={i}
            className={cn('font-mono text-[13px] leading-5 text-ink2', Platform.select({ web: 'whitespace-pre-wrap break-words' }), LABEL)}>
            {line.map((part, j) =>
              typeof part === 'string' ? (
                part
              ) : (
                // The kit Text sets its own size, so the mark repeats the line size.
                <Text key={j} className={cn('font-mono text-[13px] font-semibold leading-5 text-accent', MARK)}>
                  {part.mark}
                </Text>
              )
            )}
          </Text>
        ))}
      </View>
    </View>
  );
}
