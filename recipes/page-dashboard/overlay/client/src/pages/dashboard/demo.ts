// Demo data for the dashboard page. Every name, figure, and date is invented. Replace this file with
// data from your API (through the host useSession().apiFetch, which sends the session cookie and the
// X-CSRF-Token header) when you build the real screen.

export type Status = 'done' | 'due' | 'review' | 'blocked';
export type Priority = 'low' | 'normal' | 'high';

export type DemoItem = {
  id: string;
  name: string;
  status: Status;
  owner: string;
  /** Minutes since the epoch of the demo; larger is newer. Drives the "Updated" sort. */
  updatedAt: number;
  updatedLabel: string;
  due: string;
  notes: string;
  priority: Priority;
  notifyOwner: boolean;
  /** A reminder the day before the due date. Demo setting: no reminder is sent. */
  remind?: boolean;
};

// "In review" uses info, not accent: a red or orange accent would read like "Blocked".
export const STATUS: Record<Status, { label: string; tone: 'success' | 'warning' | 'info' | 'danger' }> = {
  done: { label: 'Done', tone: 'success' },
  due: { label: 'Due soon', tone: 'warning' },
  review: { label: 'In review', tone: 'info' },
  blocked: { label: 'Blocked', tone: 'danger' },
};

export const PRIORITIES: { value: Priority; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
];

export const DEMO_ITEMS: DemoItem[] = [
  { id: 'item-1', name: 'Quarterly vendor review', status: 'done', owner: 'Mara Kim', updatedAt: 9000, updatedLabel: '2h ago', due: '2027-01-08', notes: 'Signed off by finance.', priority: 'normal', notifyOwner: true },
  { id: 'item-2', name: 'Renew office lease', status: 'due', owner: 'Jon Diaz', updatedAt: 8700, updatedLabel: '5h ago', due: '2027-01-15', notes: 'Landlord asked for the signed copy by Thursday.', priority: 'high', notifyOwner: true, remind: true },
  { id: 'item-3', name: 'Onboarding checklist v2', status: 'review', owner: 'Ana Park', updatedAt: 7600, updatedLabel: 'Yesterday', due: '2027-01-22', notes: '', priority: 'normal', notifyOwner: false },
  { id: 'item-4', name: 'Refund for order 4471', status: 'blocked', owner: 'Lee Sato', updatedAt: 5000, updatedLabel: 'Mon', due: '2027-01-12', notes: 'Waiting on the payment provider.', priority: 'high', notifyOwner: true },
  { id: 'item-5', name: 'Update pricing page', status: 'review', owner: 'Mara Kim', updatedAt: 4900, updatedLabel: 'Mon', due: '2027-01-29', notes: '', priority: 'low', notifyOwner: false },
  { id: 'item-6', name: 'Archive 2025 invoices', status: 'done', owner: 'Ravi Bose', updatedAt: 1200, updatedLabel: 'Dec 12', due: '2026-12-12', notes: '', priority: 'low', notifyOwner: false },
];

/** The demo pretends the team tracks more tasks than the table shows. */
export const DEMO_TOTAL = 248;

export const DEMO_STATS = {
  open: { value: '42', change: '6 closed today', trend: 'up' as const, meter: { value: 26, max: 42, label: '26 of 42 in progress' } },
  dueThisWeek: {
    value: '7',
    change: '2 overdue',
    trend: 'down' as const,
    meter: { value: 2, max: 7, label: '2 of 7 overdue', tone: 'warning' as const },
  },
  completed: {
    value: '128',
    change: '+12% vs November',
    trend: 'up' as const,
    // Tasks completed per month this year, January to December. December is the figure; November is 114.
    columns: { values: [50, 70, 59, 81, 75, 95, 89, 109, 103, 115, 114, 128], label: 'Completed per month, January to December: from 50 to 128' },
  },
};

/** A blank draft for "New task". */
export function blankItem(id: string): DemoItem {
  return { id, name: '', status: 'review', owner: 'You', updatedAt: 0, updatedLabel: 'Just now', due: '', notes: '', priority: 'normal', notifyOwner: false };
}

/** A real calendar date in YYYY-MM-DD form. An empty value is allowed (no due date). */
export function isValidDate(value: string): boolean {
  if (value === '') return true;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  // The pattern has exactly three groups, so the defaults never apply.
  const [y = 0, m = 0, d = 0] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}
