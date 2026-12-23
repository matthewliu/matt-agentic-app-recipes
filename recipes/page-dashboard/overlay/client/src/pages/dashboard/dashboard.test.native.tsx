import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PortalHost } from '@rn-primitives/portal';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import * as React from 'react';
import { AccessibilityInfo } from 'react-native';

import { render } from '@/components/ui/testing';

import { ToastProvider } from '@/components/ui/components/toast';

import { isValidDate } from './demo';
import { theme } from '@/components/ui/theme';

import { themePicture } from './photos';
import DashboardScreen from './screen';

jest.mock('expo-router/head', () => ({ __esModule: true, default: () => null }));

async function renderDashboard() {
  await render(
    <ToastProvider>
      <DashboardScreen />
      {/* The discard prompt is a kit dialog, which renders in the host portal. */}
      <PortalHost />
    </ToastProvider>
  );
}

/** The testIDs in the rendered tree, in reading order. */
function testIdOrder(): string[] {
  const ids: string[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);
    const { props, children } = node as { props?: { testID?: string }; children?: unknown };
    if (props?.testID) ids.push(props.testID);
    walk(children);
  };
  walk(screen.toJSON());
  return ids;
}

const DISCARD_TITLE = 'Discard unsaved changes?';

test('every demo section shows a Demo badge (AE8)', async () => {
  await renderDashboard();
  for (const id of ['dashboard-stats', 'dashboard-items', 'dashboard-editor']) {
    expect(within(screen.getByTestId(id)).getByText('Demo')).toBeTruthy();
  }
  expect(screen.getByText('Demo data')).toBeTruthy();
});

test('the band photo comes from the theme, and a theme without one, or USE_PHOTOS false, gets the drawn picture', () => {
  const source = { uri: 'band.webp' };
  const withBand = { ...theme, photos: { band: { source, alt: 'a pier over calm water' } } };
  expect(themePicture('band', 'This quarter', withBand, true)).toEqual({ photo: source, label: 'This quarter: a pier over calm water' });
  expect(themePicture('band', 'This quarter', withBand, false)).toEqual({ photo: null, label: 'This quarter' });
  expect(themePicture('band', 'This quarter', { ...theme, photos: undefined }, true)).toEqual({ photo: null, label: 'This quarter' });
});

test('the quarter band holds the stat tiles', async () => {
  await renderDashboard();
  const band = within(screen.getByTestId('dashboard-band'));
  for (const label of ['Open tasks', 'Due this week', 'Completed in December']) expect(band.getByText(label)).toBeTruthy();
});

test('the theme frame sits on the picture layer, which phones hide, so it never wraps the bare tiles', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, 'screen.tsx'), 'utf8') as string;
  expect(source).toContain(`testID="dashboard-band" className="relative"`);
  expect(source).toMatch(/testID="dashboard-band-picture" aria-hidden className=\{cn\('absolute inset-0 hidden [^']*md:flex', slot\('media'\)\)\}/);
});

test('search narrows the table, and the empty state clears the filters', async () => {
  await renderDashboard();
  await fireEvent.changeText(screen.getByLabelText('Search tasks'), 'lease');
  expect(screen.getByText('Showing 1 of 248')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Search tasks'), 'nothing like this');
  expect(screen.getByText('No tasks match')).toBeTruthy();
  await fireEvent.press(screen.getByText('Clear filters'));
  expect(screen.getByText('Showing 6 of 248')).toBeTruthy();
});

test('saving an edit changes local state, says nothing was saved, and Undo restores it', async () => {
  await renderDashboard();
  await fireEvent.changeText(screen.getByDisplayValue('Renew office lease'), 'Renew studio lease');
  expect(screen.getByText('Unsaved changes')).toBeTruthy();
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText('Task saved (demo only, nothing was saved)')).toBeTruthy();
  expect(await screen.findByText('Kept on this page')).toBeTruthy();
  expect(screen.getAllByText('Renew studio lease').length).toBeGreaterThan(0);
  await fireEvent.press(screen.getByText('Undo'));
  expect(screen.queryAllByText('Renew studio lease')).toHaveLength(0);
});

test('Cancel puts an edited task back as it was', async () => {
  await renderDashboard();
  await fireEvent.changeText(screen.getByDisplayValue('Renew office lease'), 'Renew studio lease');
  expect(screen.getByText('Unsaved changes')).toBeTruthy();
  await fireEvent.press(screen.getByText('Cancel'));
  expect(screen.getByDisplayValue('Renew office lease')).toBeTruthy();
  expect(screen.queryByText('Unsaved changes')).toBeNull();
});

test('the table search also matches the owner, like the search card', async () => {
  await renderDashboard();
  await fireEvent.changeText(screen.getByLabelText('Search tasks'), 'Mara');
  expect(screen.getByText('Showing 2 of 248')).toBeTruthy();
});

test('an impossible due date blocks Save with a message', async () => {
  await renderDashboard();
  await fireEvent.changeText(screen.getByDisplayValue('2027-01-15'), '2027-02-31');
  expect(screen.getByText('Enter a real date, for example 2027-02-27.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Save'));
  expect(screen.queryByText('Task saved (demo only, nothing was saved)')).toBeNull();
});

test('a new task needs a name, then appears at the top of the table', async () => {
  await renderDashboard();
  await fireEvent.press(screen.getByText('New task'));
  await fireEvent.press(screen.getByText('Add task'));
  expect(screen.getByText('Enter a name for the task.')).toBeTruthy();
  await fireEvent.changeText(screen.getByPlaceholderText('What needs doing'), 'Order demo chairs');
  await fireEvent.press(screen.getByText('Add task'));
  expect(await screen.findByText('Task added (demo only, nothing was saved)')).toBeTruthy();
  // The demo total counts the local add too.
  expect(screen.getByText('Showing 7 of 249')).toBeTruthy();
});

test('the stat meters are progress bars with a value, and the chart has a text alternative', async () => {
  await renderDashboard();
  const open = screen.getByRole('progressbar', { name: '26 of 42 in progress' });
  expect(open.props.accessibilityValue).toEqual({ min: 0, max: 42, now: 26, text: '26 of 42 in progress' });
  expect(screen.getByRole('progressbar', { name: '2 of 7 overdue' })).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Completed per month, January to December: from 50 to 128' })).toBeTruthy();
});

test('search shows matching tasks and owners, and a result opens the task', async () => {
  await renderDashboard();
  // "on" matches the task "Onboarding checklist v2" and the owner "Jon Diaz".
  await fireEvent.changeText(screen.getByLabelText('Search tasks'), 'on');
  const results = within(screen.getByTestId('dashboard-search'));
  expect(results.getByLabelText('Loading results')).toBeTruthy();
  expect(await results.findByText('Owner of 1')).toBeTruthy();
  await fireEvent.press(results.getByRole('button', { name: 'Open Onboarding checklist v2' }));
  expect(screen.getByDisplayValue('Onboarding checklist v2')).toBeTruthy();
});

test('Delete removes the task, says nothing was deleted, and Undo brings it back', async () => {
  await renderDashboard();
  await fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
  expect(screen.getByText('Task deleted (demo only, nothing was deleted)')).toBeTruthy();
  expect(screen.queryByDisplayValue('Renew office lease')).toBeNull();
  await fireEvent.press(screen.getByText('Undo'));
  expect(screen.getByDisplayValue('Renew office lease')).toBeTruthy();
});

test('archiving done tasks fills the archive, and Restore puts a task back', async () => {
  await renderDashboard();
  const archive = within(screen.getByTestId('dashboard-archive'));
  expect(archive.getByText('No archived tasks')).toBeTruthy();
  await fireEvent.press(archive.getByText('Archive done tasks'));
  expect(archive.getByText('2 tasks')).toBeTruthy();
  await fireEvent.press(archive.getByRole('button', { name: 'Restore Archive 2025 invoices' }));
  expect(archive.getByText('1 task')).toBeTruthy();
  expect(screen.getByText('Archive 2025 invoices restored (demo)')).toBeTruthy();
});

test('with no edits, another task opens at once', async () => {
  await renderDashboard();
  await fireEvent.press(screen.getByRole('button', { name: 'Onboarding checklist v2' }));
  expect(screen.queryByText(DISCARD_TITLE)).toBeNull();
  expect(screen.getByDisplayValue('Onboarding checklist v2')).toBeTruthy();
});

test('with unsaved edits, another task asks first, and Keep editing keeps the draft', async () => {
  await renderDashboard();
  await fireEvent.changeText(screen.getByDisplayValue('Renew office lease'), 'Renew studio lease');
  await fireEvent.press(screen.getByRole('button', { name: 'Onboarding checklist v2' }));
  expect(screen.getByText(DISCARD_TITLE)).toBeTruthy();
  expect(screen.getByText('Your changes to this task are not saved. They will be lost.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Keep editing' }));
  expect(screen.queryByText(DISCARD_TITLE)).toBeNull();
  expect(screen.getByDisplayValue('Renew studio lease')).toBeTruthy();
  expect(screen.getByText('Unsaved changes')).toBeTruthy();
});

test('Discard drops the draft and opens the other task', async () => {
  await renderDashboard();
  await fireEvent.changeText(screen.getByDisplayValue('Renew office lease'), 'Renew studio lease');
  await fireEvent.press(screen.getByRole('button', { name: 'Onboarding checklist v2' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Discard' }));
  expect(screen.queryByText(DISCARD_TITLE)).toBeNull();
  expect(screen.getByDisplayValue('Onboarding checklist v2')).toBeTruthy();
  expect(screen.queryByDisplayValue('Renew studio lease')).toBeNull();
  // The table still has the task as it was: the draft was never saved.
  expect(screen.getByRole('button', { name: 'Renew office lease' })).toBeTruthy();
});

test('a search result asks first too', async () => {
  await renderDashboard();
  await fireEvent.changeText(screen.getByDisplayValue('Renew office lease'), 'Renew studio lease');
  await fireEvent.changeText(screen.getByLabelText('Search tasks'), 'onboarding');
  const results = within(screen.getByTestId('dashboard-search'));
  await fireEvent.press(await results.findByRole('button', { name: 'Open Onboarding checklist v2' }));
  expect(screen.getByText(DISCARD_TITLE)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Discard' }));
  expect(screen.getByDisplayValue('Onboarding checklist v2')).toBeTruthy();
});

test('reopening the task in the editor keeps the draft and does not ask', async () => {
  await renderDashboard();
  await fireEvent.changeText(screen.getByDisplayValue('Renew office lease'), 'Renew studio lease');
  await fireEvent.press(screen.getByRole('button', { name: 'Renew office lease' }));
  expect(screen.queryByText(DISCARD_TITLE)).toBeNull();
  expect(screen.getByDisplayValue('Renew studio lease')).toBeTruthy();
});

test('New task asks first when the editor has unsaved edits, and Discard starts the new task', async () => {
  await renderDashboard();
  await fireEvent.changeText(screen.getByDisplayValue('Renew office lease'), 'Renew studio lease');
  await fireEvent.press(screen.getByText('New task'));
  expect(screen.getByText(DISCARD_TITLE)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Keep editing' }));
  expect(screen.getByDisplayValue('Renew studio lease')).toBeTruthy();
  await fireEvent.press(screen.getByText('New task'));
  await fireEvent.press(screen.getByRole('button', { name: 'Discard' }));
  expect(screen.getByText('Add task')).toBeTruthy();
  expect(screen.getByPlaceholderText('What needs doing').props.value).toBe('');
});

test('an untouched new task closes without a prompt, and a named one asks first', async () => {
  await renderDashboard();
  await fireEvent.press(screen.getByText('New task'));
  await fireEvent.press(screen.getByRole('button', { name: 'Onboarding checklist v2' }));
  expect(screen.queryByText(DISCARD_TITLE)).toBeNull();
  expect(screen.getByDisplayValue('Onboarding checklist v2')).toBeTruthy();
  await fireEvent.press(screen.getByText('New task'));
  await fireEvent.changeText(screen.getByPlaceholderText('What needs doing'), 'Order demo chairs');
  await fireEvent.press(screen.getByRole('button', { name: 'Onboarding checklist v2' }));
  expect(screen.getByText(DISCARD_TITLE)).toBeTruthy();
});

test('archiving the done task in the editor asks first; other edits do not block the archive', async () => {
  await renderDashboard();
  const archive = within(screen.getByTestId('dashboard-archive'));
  // "Quarterly vendor review" is done, so the archive takes it.
  await fireEvent.press(screen.getByRole('button', { name: 'Quarterly vendor review' }));
  await fireEvent.changeText(screen.getByDisplayValue('Quarterly vendor review'), 'Quarterly vendor recap');
  await fireEvent.press(archive.getByText('Archive done tasks'));
  expect(screen.getByText('Archiving removes the task you are editing. Your changes to it will be lost.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Keep editing' }));
  expect(archive.getByText('No archived tasks')).toBeTruthy();
  expect(screen.getByDisplayValue('Quarterly vendor recap')).toBeTruthy();
  await fireEvent.press(archive.getByText('Archive done tasks'));
  await fireEvent.press(screen.getByRole('button', { name: 'Discard' }));
  expect(archive.getByText('2 tasks')).toBeTruthy();
});

test('an edit to a task that stays does not block the archive', async () => {
  await renderDashboard();
  const archive = within(screen.getByTestId('dashboard-archive'));
  await fireEvent.changeText(screen.getByDisplayValue('Renew office lease'), 'Renew studio lease');
  await fireEvent.press(archive.getByText('Archive done tasks'));
  expect(screen.queryByText(DISCARD_TITLE)).toBeNull();
  expect(archive.getByText('2 tasks')).toBeTruthy();
  expect(screen.getByDisplayValue('Renew studio lease')).toBeTruthy();
});

test('one column reads in the phone order: search results, stats, table, editor, archive', async () => {
  await renderDashboard();
  await fireEvent.changeText(screen.getByLabelText('Search tasks'), 'lease');
  const order = testIdOrder().filter((id) => ['dashboard-search', 'dashboard-stats', 'dashboard-items', 'dashboard-editor', 'dashboard-archive'].includes(id));
  expect(order).toEqual(['dashboard-search', 'dashboard-stats', 'dashboard-items', 'dashboard-editor', 'dashboard-archive']);
});

test('opening a task on one column brings the editor into view, but the first render moves nothing', async () => {
  // The React Native test setup already mocks both. mockRestore would leave those set-up mocks with no
  // implementation for later tests, so the test puts their own implementations back.
  const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent');
  const reduce = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled');
  const setupFocus = focus.getMockImplementation();
  const setupReduce = reduce.getMockImplementation();
  focus.mockImplementation(() => {});
  reduce.mockImplementation(() => Promise.resolve(true));
  focus.mockClear();
  reduce.mockClear();
  try {
    await renderDashboard();
    // Kit parts may read the motion setting on their own; the page's reads are the ones after this.
    const base = reduce.mock.calls.length;
    expect(focus).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Onboarding checklist v2' }));
    // The screen reader cursor moves to the editor title, and the page scrolls (with no animation here).
    expect(reduce).toHaveBeenCalledTimes(base + 1);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus.mock.calls[0]![0]).toBeTruthy();
    expect(focus.mock.calls[0]![1]).toBe('focus');
    // A new task scrolls too. Its Name field takes focus, so the title does not.
    await fireEvent.press(screen.getByText('New task'));
    expect(reduce).toHaveBeenCalledTimes(base + 2);
    expect(focus).toHaveBeenCalledTimes(1);
  } finally {
    focus.mockImplementation(setupFocus ?? (() => {}));
    reduce.mockImplementation(setupReduce ?? (() => Promise.resolve(false)));
  }
});

test('Discard during a save stops the save, so the other task stays open', async () => {
  await renderDashboard();
  await fireEvent.changeText(screen.getByDisplayValue('Renew office lease'), 'Renew studio lease');
  await fireEvent.press(screen.getByText('Save'));
  await fireEvent.press(screen.getByRole('button', { name: 'Onboarding checklist v2' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Discard' }));
  // Longer than the demo save (400 ms).
  await act(() => new Promise((done) => setTimeout(done, 600)));
  expect(screen.getByDisplayValue('Onboarding checklist v2')).toBeTruthy();
  expect(screen.queryByText('Task saved (demo only, nothing was saved)')).toBeNull();
  expect(screen.getByRole('button', { name: 'Renew office lease' })).toBeTruthy();
});

test('the two-column grid is web only, and the editor has one place in the tree', () => {
  const source = readFileSync(join(__dirname, 'screen.tsx'), 'utf8');
  expect(source.match(/<ItemEditor\b/g)).toHaveLength(1);
  expect(source).toContain("Platform.select({ web: 'lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:items-start' })");
});

test('due dates must be real calendar dates', () => {
  expect(isValidDate('')).toBe(true);
  expect(isValidDate('2027-02-27')).toBe(true);
  expect(isValidDate('2028-02-29')).toBe(true);
  expect(isValidDate('2027-02-29')).toBe(false);
  expect(isValidDate('27/02/2027')).toBe(false);
});
