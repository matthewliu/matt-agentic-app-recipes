// Below 640 px the native table renders stacked cards. jest.mock applies to the whole file, so this test has its own.
import { screen } from '@testing-library/react-native';
import * as React from 'react';

import { render } from '@/components/ui/testing';

import { DataTable, type Column } from '../table';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }),
}));

type Row = { id: string; name: string };
const COLUMNS: Column<Row>[] = [{ key: 'name', label: 'Name', value: (r) => r.name, sortable: true }];
const ROWS: Row[] = [
  { id: 'a', name: 'Alpha' },
  { id: 'b', name: 'Bravo' },
  { id: 'c', name: 'Charlie' },
];

test('narrow screens get stacked cards with a label per value and no sort buttons', async () => {
  await render(<DataTable caption="Items" columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} />);
  expect(screen.getAllByText('Name')).toHaveLength(3);
  expect(screen.queryByRole('button', { name: 'Name' })).toBeNull();
});
