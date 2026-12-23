// A skin slot override replaces the base class; a missing slot keeps it.
import { cn } from '@/lib/utils';

import { buttonVariants } from '../button';

jest.mock('@/components/ui/theme/active', () => {
  const base = jest.requireActual('@/themes/base');
  return {
    tokens: base.tokens,
    theme: { ...base.theme, skin: { ...base.theme.skin, slots: { 'button.primary': 'rounded-none border-2 border-ink' } } },
  };
});

test('a slot override replaces the base class', () => {
  const classes = cn(buttonVariants({ variant: 'primary' })).split(' ');
  expect(classes).toContain('rounded-none');
  expect(classes).not.toContain('rounded-md');
  expect(classes).toContain('border-ink');
  expect(classes).not.toContain('border-transparent');
});

test('a variant without a slot keeps the base class', () => {
  const classes = cn(buttonVariants({ variant: 'secondary' })).split(' ');
  expect(classes).toContain('rounded-md');
  expect(classes).not.toContain('rounded-none');
});
