import * as React from 'react';
import { Platform, TextInput, type TextInputProps } from 'react-native';

import { slot, useTheme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { useField, useFieldProps } from './form-field';

const BASE = cn(
  'min-h-11 w-full rounded-md border border-border-strong bg-surface px-3 font-body text-base text-ink',
  Platform.select({
    // dark:focus-visible: a theme's dark: border color would otherwise beat the focus edge in dark mode.
    // max-md:text-[16px]: iOS Safari zooms into a field with text under 16 px, and a dense theme sets text-base lower.
    web: 'h-control min-h-0 max-md:text-[16px] outline-none transition-colors placeholder:text-muted focus-visible:border-focus dark:focus-visible:border-focus focus-visible:ring-2 focus-visible:ring-focus/30 disabled:cursor-not-allowed',
  }),
  slot('input')
);

// A read-only value. In dark mode the sunken well is darker than an editable field and read as emphasis,
// so there it is a clear field with a dashed edge.
const READ_ONLY = 'bg-sunken text-muted dark:border-dashed dark:border-border dark:bg-transparent';

type InputProps = TextInputProps & {
  /** The field, so a form can move focus to it (React 19 passes ref as a prop). */
  ref?: React.Ref<React.ComponentRef<typeof TextInput>>;
  invalid?: boolean;
  /**
   * A value people can read, select, and copy but not change (for example a sign-in email). Unlike a
   * disabled field it keeps full contrast and stays in the tab order.
   */
  readOnly?: boolean;
};

function Input({ className, invalid, editable, readOnly = false, ...props }: InputProps) {
  const field = useField();
  const fieldProps = useFieldProps();
  const { palette } = useTheme();
  const isInvalid = invalid || !!field?.error;
  const disabled = !readOnly && (field?.disabled || editable === false);
  return (
    <TextInput
      placeholderTextColor={Platform.OS === 'web' ? undefined : palette.muted}
      editable={!disabled && !readOnly}
      readOnly={readOnly || undefined}
      aria-readonly={readOnly || undefined}
      // dark:border-danger too: it replaces a theme's dark: border color, which would hide the error edge.
      className={cn(BASE, isInvalid && 'border-danger dark:border-danger', disabled && 'opacity-60', readOnly && READ_ONLY, className)}
      {...fieldProps}
      aria-invalid={isInvalid || undefined}
      {...props}
    />
  );
}

function Textarea({ className, numberOfLines = 4, ...props }: InputProps) {
  return (
    <Input
      multiline
      numberOfLines={numberOfLines}
      textAlignVertical="top"
      className={cn('min-h-28 py-2', Platform.select({ web: 'h-auto' }), className)}
      {...props}
    />
  );
}

export { Input, Textarea };
export type { InputProps };
