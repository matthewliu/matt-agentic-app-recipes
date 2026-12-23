import { act, fireEvent, screen } from '@testing-library/react-native';
import * as React from 'react';
import { StyleSheet } from 'react-native';

import { render } from '@/components/ui/testing';

import { Avatar, initials } from '../avatar';
import { Button } from '../button';
import { Card, CardHead, RecordNumber, tiltClass } from '../card';
import { RadioGroup } from '../choice';
import { CodeBlock } from '../code-block';
import { Combobox } from '../combobox';
import { Figure, FLAPS } from '../figure';
import { FormField } from '../form-field';
import { Input } from '../input';
import { ColumnChart, Meter } from '../meter';
import { DataTable, type Column } from '../table';
import { compare } from '../table-model';
import { Text } from '../text';
import { ToastProvider, useToast } from '../toast';

type Row = { id: string; name: string; amount: number };
const ROWS: Row[] = [
  { id: 'a', name: 'Bravo', amount: 20 },
  { id: 'b', name: 'Alpha', amount: 100 },
  { id: 'c', name: 'Charlie', amount: 3 },
];
const COLUMNS: Column<Row>[] = [
  { key: 'name', label: 'Name', value: (r) => r.name, sortable: true },
  { key: 'amount', label: 'Amount', value: (r) => r.amount, sortable: true, numeric: true },
];
// Row order, read from the name cells. Role queries skip table cells: RNTL matches accessible elements only.
const names = () => screen.getAllByText(/^(Alpha|Bravo|Charlie)$/).map((n) => n.props.children);

describe('Button', () => {
  test('loading sets aria-busy and blocks presses', async () => {
    const onPress = jest.fn();
    await render(
      <Button loading onPress={onPress}>
        Save
      </Button>
    );
    const button = screen.getByRole('button');
    expect(button).toBeBusy();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('FormField', () => {
  test('an error reaches assistive technology with the control', async () => {
    await render(
      <FormField label="Owner email" error="Enter an email address.">
        <Input value="x" onChangeText={() => {}} />
      </FormField>
    );
    const input = screen.getByLabelText('Owner email');
    expect(input.props['aria-invalid']).toBe(true);
    expect(input.props.accessibilityHint).toBe('Enter an email address.');
    expect(input.props['aria-describedby']).toMatch(/-error$/);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter an email address.');
  });

  test('a hint without an error is described, and the control is not invalid', async () => {
    await render(
      <FormField label="Name" hint="Shown in lists.">
        <Input value="" onChangeText={() => {}} />
      </FormField>
    );
    const input = screen.getByLabelText('Name');
    expect(input.props['aria-invalid']).toBeUndefined();
    expect(input.props['aria-describedby']).toMatch(/-hint$/);
  });

  test('with a hint and an error, only the shown error is described', async () => {
    await render(
      <FormField label="Due date" hint="Year, month, and day." error="Enter a real date.">
        <Input value="2027-02-31" onChangeText={() => {}} />
      </FormField>
    );
    const input = screen.getByLabelText('Due date');
    expect(input.props['aria-describedby']).toMatch(/^[^ ]+-error$/);
    expect(screen.queryByText('Year, month, and day.')).toBeNull();
  });
});

describe('DataTable', () => {
  afterEach(() => jest.restoreAllMocks());

  test('sort toggles ascending then descending', async () => {
    await render(<DataTable caption="Items" columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} />);
    expect(names()).toEqual(['Bravo', 'Alpha', 'Charlie']);
    await fireEvent.press(screen.getByLabelText('Name'));
    expect(names()).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(screen.getByLabelText('Name, sorted ascending')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Name, sorted ascending'));
    expect(names()).toEqual(['Charlie', 'Bravo', 'Alpha']);
    expect(screen.getByLabelText('Name, sorted descending')).toBeTruthy();
  });

  test('numbers sort by value, not as text', () => {
    expect([100, 20, 3].sort(compare)).toEqual([3, 20, 100]);
    expect(['item 10', 'item 9'].sort(compare)).toEqual(['item 9', 'item 10']);
  });

  test('empty, loading, and error states show their messages', async () => {
    const { rerender } = await render(
      <DataTable caption="Items" columns={COLUMNS} rows={[]} rowKey={(r) => r.id} empty={{ title: 'No items yet' }} />
    );
    expect(screen.getByText('No items yet')).toBeTruthy();
    await rerender(<DataTable caption="Items" columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} state="loading" />);
    expect(screen.getByLabelText('Loading Items')).toBeTruthy();
    const retry = jest.fn();
    await rerender(
      <DataTable caption="Items" columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} state="error" error={{ title: 'Items did not load', retry }} />
    );
    expect(screen.getByText('Items did not load')).toBeTruthy();
    await fireEvent.press(screen.getByText('Try again'));
    expect(retry).toHaveBeenCalled();
  });
});

describe('Combobox', () => {
  const OPTIONS = [
    { value: 'n', label: 'North studio' },
    { value: 's', label: 'South studio' },
    { value: 'e', label: 'East workshop' },
  ];

  test('filters as the user types and announces the count', async () => {
    const onValueChange = jest.fn();
    await render(<Combobox label="Team" options={OPTIONS} value={null} onValueChange={onValueChange} />);
    const input = screen.getByRole('combobox');
    await fireEvent.changeText(input, 'studio');
    expect(screen.getByText('2 results')).toBeTruthy();
    expect(screen.queryByText('East workshop')).toBeNull();
    await fireEvent.press(screen.getByText('South studio'));
    expect(onValueChange).toHaveBeenCalledWith('s');
  });

  test('an unmatched filter shows No results', async () => {
    await render(<Combobox label="Team" options={OPTIONS} value={null} onValueChange={() => {}} />);
    await fireEvent.changeText(screen.getByRole('combobox'), 'zzz');
    expect(screen.getAllByText('No results').length).toBeGreaterThan(0);
  });

  test('on blur, typed text that was not chosen goes back to the chosen label', async () => {
    jest.useFakeTimers();
    try {
      await render(<Combobox label="Team" options={OPTIONS} value="n" onValueChange={() => {}} />);
      const input = screen.getByRole('combobox');
      await fireEvent.changeText(input, 'North stu');
      await fireEvent(input, 'blur');
      await act(() => jest.advanceTimersByTime(200));
      expect(input.props.value).toBe('North studio');
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('Toast', () => {
  function Trigger() {
    const toast = useToast();
    return <Button onPress={() => toast.show('Item saved')}>Save</Button>;
  }

  test('shows the message in a polite status region', async () => {
    await render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>
    );
    await fireEvent.press(screen.getByText('Save'));
    expect(screen.getByText('Item saved')).toBeTruthy();
    const region = screen.getByTestId('toast-region');
    expect(region.props.role).toBe('status');
    expect(region.props['aria-live']).toBe('polite');
    expect(region).toHaveTextContent(/Item saved/);
  });

  test('useToast outside a provider explains the fix', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(render(<Trigger />)).rejects.toThrow(/ToastProvider/);
  });

  // A page closes its own toast by id, so it never closes a toast that another page raised later.
  test('dismiss with an id closes only that toast, and a toast closes by itself', async () => {
    jest.useFakeTimers();
    try {
      let api: ReturnType<typeof useToast> | null = null;
      function Grab() {
        api = useToast();
        return null;
      }
      await render(
        <ToastProvider>
          <Grab />
        </ToastProvider>
      );
      let first = 0;
      await act(async () => {
        first = api!.show('First');
      });
      await act(async () => {
        api!.show('Second');
      });
      await act(async () => api!.dismiss(first));
      expect(screen.getByText('Second')).toBeTruthy();
      await act(async () => {
        jest.runOnlyPendingTimers();
      });
      expect(screen.queryByText('Second')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('Text and Avatar', () => {
  test('heading variants carry a heading role and level', async () => {
    await render(<Text variant="h2">Title</Text>);
    const heading = screen.getByRole('heading');
    expect(heading.props['aria-level']).toBe(2);
  });

  test('initials come from the first and last name', () => {
    expect(initials('Avery Quinn')).toBe('AQ');
    expect(initials('Sam')).toBe('SA');
    expect(initials('  ')).toBe('?');
  });

  test('an avatar without an image shows initials and reads as the name', async () => {
    await render(<Avatar name="Avery Quinn" />);
    expect(screen.getByRole('img', { name: 'Avery Quinn' })).toBeTruthy();
    expect(screen.getByText('AQ', { includeHiddenElements: true })).toBeTruthy();
  });
});

describe('Meter and ColumnChart', () => {
  type Node = ReturnType<typeof screen.getByRole>;
  // The views directly inside a track or chart: the fill first, or one view per column.
  const parts = (node: Node) => node.children.filter((c): c is Node => typeof c !== 'string');
  const fill = (bar: Node) => parts(bar)[0]!;

  test('a meter is a named progress bar, and its fill stays inside the track', async () => {
    await render(<Meter value={50} max={40} label="50 of 40 done" />);
    const bar = screen.getByRole('progressbar', { name: '50 of 40 done' });
    expect(bar.props.accessibilityValue).toEqual({ min: 0, max: 40, now: 50, text: '50 of 40 done' });
    expect(StyleSheet.flatten(fill(bar).props.style).width).toBe('100%');
  });

  test('a meter with no whole draws an empty fill', async () => {
    await render(<Meter value={3} max={0} label="No items" />);
    expect(StyleSheet.flatten(fill(screen.getByRole('progressbar', { name: 'No items' })).props.style).width).toBe('0%');
  });

  test('a column chart is one named image, with no column below the baseline', async () => {
    await render(<ColumnChart values={[4, -2, 8]} label="Three months: 4, -2, and 8" />);
    const chart = screen.getByRole('img', { name: 'Three months: 4, -2, and 8' });
    const heights = parts(chart).map((n) => StyleSheet.flatten(n.props.style)?.height);
    expect(heights).toEqual(['50%', '0%', '100%']);
  });
});

// Kit 0.11.0 signature details. The tests run in every theme, so each one checks the theme's own setting.
describe('Signature details', () => {
  test('a figure reads whole: plain text, or flap cells under one label', async () => {
    await render(<Figure text="42 AM" />);
    if (FLAPS) {
      // One label for the row; the cells are one character each and hidden from screen readers.
      expect(screen.getByLabelText('42 AM')).toBeTruthy();
      expect(screen.queryByText('42 AM')).toBeNull();
      for (const ch of ['4', '2', 'A', 'M']) expect(screen.getByText(ch, { includeHiddenElements: true })).toBeTruthy();
    } else {
      expect(screen.getByText('42 AM')).toBeTruthy();
    }
  });

  test('a code block shows its caption and its lines, with the marked part in the line', async () => {
    await render(<CodeBlock label="The search as an API request (demo)" lines={[['GET /api/tasks?q=', { mark: 'lea' }], ['Accept: application/json']]} />);
    expect(screen.getByText('The search as an API request (demo)')).toBeTruthy();
    expect(screen.getByText('lea')).toBeTruthy();
    expect(screen.getByText('Accept: application/json')).toBeTruthy();
  });

  test('a card head keeps its content, and the record number chip shows the number', async () => {
    await render(
      <Card>
        <CardHead selected>
          <Text>Edit item</Text>
          <RecordNumber value="No. 0002" />
        </CardHead>
      </Card>
    );
    expect(screen.getByText('Edit item')).toBeTruthy();
    expect(screen.getByText('No. 0002')).toBeTruthy();
  });

  test('card options show a badge and keep one choice', async () => {
    const onValueChange = jest.fn();
    await render(
      <RadioGroup
        variant="cards"
        label="Choose how to pay"
        value="yearly"
        onValueChange={onValueChange}
        options={[
          { value: 'yearly', label: 'Yearly', badge: 'Best value' },
          { value: 'monthly', label: 'Monthly' },
        ]}
      />
    );
    expect(screen.getByText('Best value')).toBeTruthy();
    fireEvent.press(screen.getByText('Monthly'));
    expect(onValueChange).toHaveBeenCalledWith('monthly');
  });

  test('tilt classes alternate only when the theme tilts cards on the web', () => {
    // Jest renders iOS and Android here, which keep cards straight.
    expect(tiltClass(0)).toBe('');
    expect(tiltClass(1)).toBe('');
  });
});
