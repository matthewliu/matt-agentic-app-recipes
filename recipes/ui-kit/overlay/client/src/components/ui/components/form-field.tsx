import * as React from 'react';
import { Platform, View } from 'react-native';

import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { useAnnounce } from './announce';
import { Text } from './text';

type FieldState = {
  id: string;
  labelId: string;
  label: string;
  describedBy?: string;
  /** Error text, also the native accessibility hint. */
  error?: string;
  hint?: string;
  disabled?: boolean;
};

const FieldContext = React.createContext<FieldState | null>(null);

/** Accessibility props for a control inside a FormField. Controls spread these. */
function useFieldProps() {
  const field = React.useContext(FieldContext);
  if (!field) return {};
  return {
    nativeID: field.id,
    'aria-labelledby': field.labelId,
    'aria-describedby': field.describedBy,
    'aria-invalid': field.error ? true : undefined,
    accessibilityLabel: field.label,
    accessibilityHint: Platform.OS === 'web' ? undefined : (field.error ?? field.hint),
    disabled: field.disabled,
  } as const;
}

function useField() {
  return React.useContext(FieldContext);
}

type FormFieldProps = {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
};

/** A labeled control with hint and error text that assistive technology reads with the control. */
function FormField({ label, hint, error, required, disabled, className, children }: FormFieldProps) {
  const base = React.useId().replace(/:/g, '');
  const ids = { id: `${base}-control`, labelId: `${base}-label`, hintId: `${base}-hint`, errorId: `${base}-error` };
  // The error replaces the hint on screen, so name only the text that renders: a missing id breaks aria-describedby.
  const describedBy = [hint && !error ? ids.hintId : null, error ? ids.errorId : null].filter(Boolean).join(' ') || undefined;
  const value = { id: ids.id, labelId: ids.labelId, label, describedBy, error, hint, disabled };
  useAnnounce(error ? `${label}: ${error}` : null);
  return (
    <FieldContext.Provider value={value}>
      <View className={cn('gap-1.5', disabled && 'opacity-60', className)}>
        <Text nativeID={ids.labelId} className={cn('text-sm font-medium text-ink', slot('field.label'))} {...(Platform.OS === 'web' ? { htmlFor: ids.id } : {})}>
          {label}
          {required ? <Text className="text-danger"> *</Text> : null}
        </Text>
        {children}
        {hint && !error ? (
          <Text nativeID={ids.hintId} variant="muted">
            {hint}
          </Text>
        ) : null}
        {error ? (
          <Text nativeID={ids.errorId} role="alert" className="text-sm font-medium text-danger">
            {error}
          </Text>
        ) : null}
      </View>
    </FieldContext.Provider>
  );
}

export { FormField, useField, useFieldProps };
