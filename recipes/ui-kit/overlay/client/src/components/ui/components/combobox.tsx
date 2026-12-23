import * as React from 'react';
import { Platform, Pressable, ScrollView, TextInput, View, type TextInputKeyPressEvent } from 'react-native';

import { Check, ChevronDown } from '@/components/ui/icons';
import { slot, useTheme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { useField, useFieldProps } from './form-field';
import { Icon } from './icon';
import { FLOATING } from './overlay';
import { Text } from './text';

type ComboboxOption = { value: string; label: string };

type ComboboxProps = {
  options: ComboboxOption[];
  value: string | null;
  onValueChange: (value: string | null) => void;
  placeholder?: string;
  /** Accessible name when the combo box is not inside a FormField. */
  label?: string;
  className?: string;
};

function matches(option: ComboboxOption, query: string) {
  return option.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
}

/** A text field that filters a list of options. Arrow keys move, Enter picks, Escape closes. */
function Combobox({ options, value, onValueChange, placeholder = 'Type to filter', label, className }: ComboboxProps) {
  const field = useField();
  const fieldProps = useFieldProps();
  const { palette, tokens } = useTheme();
  const base = React.useId().replace(/:/g, '');
  const listId = `${base}-list`;
  const selected = options.find((o) => o.value === value) ?? null;
  const [query, setQuery] = React.useState(selected?.label ?? '');
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(0);

  // Show the whole list while the text still equals the chosen label.
  const filtered = React.useMemo(
    () => (selected && query === selected.label ? options : options.filter((o) => matches(o, query))),
    [options, query, selected]
  );
  const count = filtered.length;
  const announcement = !open ? '' : count === 0 ? 'No results' : `${count} ${count === 1 ? 'result' : 'results'}`;

  // The label of the committed value. On blur, typed text that was not chosen goes back to it, so the field never
  // shows text that does not match the value the parent holds.
  const selectedLabel = selected?.label ?? '';
  const committed = React.useRef(selectedLabel);
  React.useEffect(() => {
    committed.current = selectedLabel;
  }, [selectedLabel]);
  // A new value from the parent puts its label in the field. This adjusts state during render, not in an effect,
  // so the field never renders one frame with the old text.
  const [shownLabel, setShownLabel] = React.useState(selectedLabel);
  if (shownLabel !== selectedLabel) {
    setShownLabel(selectedLabel);
    setQuery(selectedLabel);
  }

  function choose(option: ComboboxOption) {
    committed.current = option.label;
    onValueChange(option.value);
    setQuery(option.label);
    setOpen(false);
  }

  function onKeyPress(event: TextInputKeyPressEvent) {
    const key = event.nativeEvent.key;
    const prevent = () => (event as unknown as { preventDefault?: () => void }).preventDefault?.();
    if (key === 'ArrowDown') {
      prevent();
      if (!open) setOpen(true);
      else setActive((i) => Math.min(i + 1, Math.max(count - 1, 0)));
    } else if (key === 'ArrowUp') {
      prevent();
      setActive((i) => Math.max(i - 1, 0));
    } else if (key === 'Enter' && open && filtered[active]) {
      prevent();
      choose(filtered[active]);
    } else if (key === 'Escape' && open) {
      prevent();
      setOpen(false);
      setQuery(selected?.label ?? '');
    }
  }

  const activeId = open && filtered[active] ? `${base}-opt-${filtered[active].value}` : undefined;
  // Keep the active option in view when the arrow keys move past the visible rows of a long list.
  React.useEffect(() => {
    if (Platform.OS === 'web' && activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);
  // Web-only ARIA that React Native's types do not list. React Native Web passes these to the DOM.
  // aria-controls must name an element in the DOM, so it is set only while the list is open.
  const webAria =
    Platform.OS === 'web'
      ? { 'aria-controls': open ? listId : undefined, 'aria-activedescendant': activeId, 'aria-autocomplete': 'list' }
      : {};

  return (
    <View className={cn('relative', className)}>
      <View className="justify-center">
        <TextInput
          role="combobox"
          aria-expanded={open}
          aria-label={field ? undefined : label}
          value={query}
          placeholder={placeholder}
          placeholderTextColor={Platform.OS === 'web' ? undefined : palette.muted}
          onChangeText={(text) => {
            setQuery(text);
            setActive(0);
            setOpen(true);
            if (text === '') {
              committed.current = '';
              onValueChange(null);
            }
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            // Let a press on an option land before the list closes. Then drop text that was typed but not chosen.
            setTimeout(() => {
              setOpen(false);
              setQuery(committed.current);
            }, 150);
          }}
          onKeyPress={onKeyPress}
          className={cn(
            'min-h-11 w-full rounded-md border border-border-strong bg-surface pl-3 pr-9 font-body text-base text-ink',
            Platform.select({
              // max-md:text-[16px]: iOS Safari zooms into a field with text under 16 px.
              web: 'h-control min-h-0 max-md:text-[16px] outline-none placeholder:text-muted focus-visible:border-focus dark:focus-visible:border-focus focus-visible:ring-2 focus-visible:ring-focus/30',
            }),
            slot('input'),
            // After the theme slot, in both modes: a theme border color used to replace the error edge.
            field?.error && 'border-danger dark:border-danger'
          )}
          {...fieldProps}
          {...(webAria as object)}
        />
        <View pointerEvents="none" className="absolute right-3">
          <Icon as={ChevronDown} size={16} className="text-muted" />
        </View>
      </View>
      <Text role="status" aria-live="polite" className="sr-only absolute h-px w-px overflow-hidden opacity-0">
        {announcement}
      </Text>
      {open ? (
        <View
          nativeID={listId}
          {...((Platform.OS === 'web' ? { role: 'listbox' } : { role: 'list' }) as object)}
          aria-label={label ?? field?.label}
          style={{ boxShadow: tokens.shadow.md }}
          // A long list scrolls inside its 16rem height: overflow-hidden used to cut off the options past the sixth.
          // The web scrolls the listbox itself, so the options stay its children; a device scrolls a ScrollView.
          className={cn(
            FLOATING,
            'absolute left-0 right-0 top-full z-50 mt-1 max-h-64 p-1',
            Platform.select({ web: 'overflow-y-auto', default: 'overflow-hidden' }),
            slot('menu')
          )}>
          <ListBody>
          {count === 0 ? (
            <Text variant="muted" className="px-2 py-2">
              No results
            </Text>
          ) : (
            filtered.map((option, index) => {
              const isSelected = option.value === value;
              return (
                <Pressable
                  key={option.value}
                  nativeID={`${base}-opt-${option.value}`}
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={-1}
                  onPress={() => choose(option)}
                  className={cn(
                    'min-h-10 flex-row items-center justify-between rounded-sm px-2 py-2 active:bg-sunken',
                    index === active && 'bg-sunken',
                    Platform.select({ web: 'cursor-pointer' })
                  )}>
                  <Text className="text-sm">{option.label}</Text>
                  {isSelected ? <Icon as={Check} size={16} className="text-accent" /> : null}
                </Pressable>
              );
            })
          )}
          </ListBody>
        </View>
      ) : null}
    </View>
  );
}

/** The option list body: the web listbox scrolls itself; iOS and Android need a ScrollView. */
function ListBody({ children }: { children: React.ReactNode }) {
  if (Platform.OS === 'web') return <>{children}</>;
  return (
    <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled>
      {children}
    </ScrollView>
  );
}

export { Combobox };
export type { ComboboxOption, ComboboxProps };
