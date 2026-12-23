// Dashboard page: stat cards, a sortable task table with search and a status filter, an edit panel,
// an actions menu, and toasts. Every surface uses demo data from ./demo and is labeled "Demo".
// Nothing here calls an API: edits change local state only.
import Head from 'expo-router/head';
import * as React from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';

import { Avatar } from '@/components/ui/components/avatar';
import { Badge, DemoBadge } from '@/components/ui/components/badge';
import { Button } from '@/components/ui/components/button';
import { Card, CARD_HEAD_LABEL, CardHead, RecordNumber, StatCard } from '@/components/ui/components/card';
import { CodeBlock, SHOW_CODE_SAMPLES } from '@/components/ui/components/code-block';
import { Checkbox, RadioGroup, Switch } from '@/components/ui/components/choice';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/components/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/components/dropdown-menu';
import { EmptyState } from '@/components/ui/components/empty-state';
import { Figure } from '@/components/ui/components/figure';
import { FOCUS_RING, pressedState } from '@/components/ui/components/focus';
import { FormField } from '@/components/ui/components/form-field';
import { Icon } from '@/components/ui/components/icon';
import { Input, Textarea } from '@/components/ui/components/input';
import { SearchField } from '@/components/ui/components/search';
import { LoadingRegion, Skeleton } from '@/components/ui/components/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, type Option } from '@/components/ui/components/select';
import { DataTable, type Column } from '@/components/ui/components/table';
import { Text } from '@/components/ui/components/text';
import { useToast } from '@/components/ui/components/toast';
import { CircleCheck, Ellipsis, Inbox, Plus, RotateCcw, Trash, TriangleAlert, TrendingUp, User } from '@/components/ui/icons';
import { Placeholder } from '@/components/ui/placeholder/placeholder';
import { PAGE_SCROLL_PROPS } from '@/components/ui/shell';
import { slot, theme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { blankItem, DEMO_ITEMS, DEMO_STATS, DEMO_TOTAL, isValidDate, PRIORITIES, STATUS, type DemoItem, type Priority, type Status } from './demo';
import { themePicture } from './photos';

/** The picture seed of the "This quarter" band. */
const BAND = 'dashboard-band';
const BAND_PICTURE = themePicture('band', 'This quarter');

// effects.statRow 'course': the three stat tiles share one card. Tiles drop their own frame and shadow, and
// a border-border rule separates them.
const COURSE = theme.skin.effects.statRow === 'course';
const TILE = 'rounded-none border-0 border-border bg-transparent';
function StatRow({ children }: { children: React.ReactNode }) {
  return COURSE ? (
    <Card kind="list" className="flex-row flex-wrap md:flex-nowrap">
      {children}
    </Card>
  ) : (
    <View className="flex-row flex-wrap gap-3 md:flex-nowrap md:gap-4">{children}</View>
  );
}

const STATUS_OPTIONS = (Object.keys(STATUS) as Status[]).map((value) => ({ value, label: STATUS[value].label }));
const ALL = { value: 'all', label: 'All statuses' };

// effects.recordNumbers (kit 0.11.0): the selected row and the editor head show the item's record number. The
// number comes from the demo id's digits ("item-2" is No. 0002), so it stays the same across edits.
const RECORDS = theme.skin.effects.recordNumbers === true;
const recordNumber = (id: string) => `No. ${(id.match(/\d+$/)?.[0] ?? '0').padStart(4, '0')}`;

// The Demo badge stays on the title row. On a phone the detail and controls take their own row below it:
// wrapped after a select, the badge floated in the middle of the row.
// head: where the title row sits. card (default): first in a padded card, as the card's CardHead, which a theme can
// style as a bar or a rule. flush: first in a list card with no padding. none: outside a card.
function SectionHead({
  title,
  detail,
  live,
  titleRef,
  record,
  head = 'card',
  children,
}: {
  title: string;
  detail?: string;
  live?: boolean;
  /** A ref to the title, so the page can move focus to it. On the web the title then takes tabIndex -1. */
  titleRef?: React.Ref<React.ComponentRef<typeof Text>>;
  /** The record number of the item this card edits (effects.recordNumbers): a chip, on the selected-row fill. */
  record?: string;
  head?: 'card' | 'flush' | 'none';
  children?: React.ReactNode;
}) {
  // live: the detail is a status that screen readers announce. The region stays mounted while it is empty,
  // because a region that appears with its text is not announced.
  const extra = !!detail || !!children || !!live;
  const focusable = titleRef && Platform.OS === 'web' ? ({ tabIndex: -1 } as object) : {};
  const label = head === 'none' ? '' : CARD_HEAD_LABEL;
  const row = (
    <View className="gap-2 md:flex-row md:items-center">
      <View className={cn('flex-row items-center gap-2', extra ? 'md:mr-auto' : 'md:flex-1')}>
        <Text ref={titleRef} variant="h3" level={2} className={cn('mr-auto', label)} {...focusable}>
          {title}
        </Text>
        {record ? <RecordNumber value={record} /> : null}
        <DemoBadge />
      </View>
      {extra ? (
        <View className="flex-row flex-wrap items-center gap-2">
          {live ? (
            <Text variant="muted" aria-live="polite" accessibilityLiveRegion="polite" className={label}>
              {detail ?? ''}
            </Text>
          ) : detail ? (
            <Text variant="muted" className={label}>
              {detail}
            </Text>
          ) : null}
          {children}
        </View>
      ) : null}
    </View>
  );
  if (head === 'none') return row;
  return (
    <CardHead flush={head === 'flush'} selected={!!record} className={head === 'flush' ? 'px-4 pt-4 md:px-5' : undefined}>
      {row}
    </CardHead>
  );
}

/** How long the demo save takes, so the Saving state shows. Nothing is sent. */
const SAVE_MS = 400;

function ItemEditor({
  item,
  isNew,
  onSave,
  onCancel,
  onDelete,
  onDirtyChange,
  titleRef,
}: {
  item: DemoItem;
  isNew: boolean;
  onSave: (item: DemoItem) => void;
  onCancel: () => void;
  onDelete: (item: DemoItem) => void;
  /** Called when the draft starts or stops differing from the task, so the page can ask before it drops edits. */
  onDirtyChange: (dirty: boolean) => void;
  titleRef?: React.Ref<React.ComponentRef<typeof Text>>;
}) {
  const [draft, setDraft] = React.useState(item);
  const [tried, setTried] = React.useState(false);
  // The header status: idle, saving (the Save button shows its spinner), or saved (after the save lands).
  const [status, setStatus] = React.useState<'idle' | 'saving' | 'saved'>('idle');
  // Set when a save lands, so the editor shows "Kept on this page" for the saved task.
  const [justSaved, setJustSaved] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  // Another task opened while a save ran (the person chose Discard): the save stops, so it cannot land on the
  // old task and pull the selection back. A save that lands has already cleared its timer.
  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    },
    [item]
  );
  // Another task (or the saved copy of this one) resets the form. The reset runs during render, not in an
  // effect, so the fields never show one frame of the old task.
  const [shownItem, setShownItem] = React.useState(item);
  if (shownItem !== item) {
    setShownItem(item);
    setDraft(item);
    setTried(false);
    setStatus(justSaved ? 'saved' : 'idle');
    setJustSaved(false);
  }
  // remind is optional, so a switch turned on and off again (false) still matches a task without it.
  const dirty = JSON.stringify({ ...draft, remind: !!draft.remind }) !== JSON.stringify({ ...item, remind: !!item.remind });
  React.useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  // An editor that closes (for example, its task was archived) has nothing left to discard.
  React.useEffect(() => () => onDirtyChange(false), [onDirtyChange]);
  const set = <K extends keyof DemoItem>(key: K, value: DemoItem[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const nameRef = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  const dateRef = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  // A new task starts in its Name field, from the button or the N shortcut: focus used to stay on the page.
  React.useEffect(() => {
    if (isNew) nameRef.current?.focus();
  }, [isNew, item]);

  const nameError = tried && draft.name.trim() === '' ? 'Enter a name for the task.' : undefined;
  const dateError = isValidDate(draft.due) ? undefined : 'Enter a real date, for example 2027-02-27.';
  const statusOption: Option = { value: draft.status, label: STATUS[draft.status].label };

  const save = () => {
    setTried(true);
    // A failed save moves focus to the first field with an error, so keyboard and screen-reader users land on it.
    if (draft.name.trim() === '') return nameRef.current?.focus();
    if (dateError) return dateRef.current?.focus();
    setStatus('saving');
    timer.current = setTimeout(() => {
      timer.current = null;
      setJustSaved(true);
      onSave({ ...draft, name: draft.name.trim() });
    }, SAVE_MS);
  };

  const statusText = status === 'saving' ? 'Saving' : dirty ? 'Unsaved changes' : status === 'saved' ? 'Kept on this page' : undefined;

  return (
    <Card testID="dashboard-editor" className="gap-4">
      <SectionHead
        title={isNew ? 'New task' : 'Edit task'}
        detail={statusText}
        live
        titleRef={titleRef}
        record={RECORDS && !isNew ? recordNumber(item.id) : undefined}
      />
      <FormField label="Name" error={nameError} required>
        <Input ref={nameRef} value={draft.name} onChangeText={(v) => set('name', v)} placeholder="What needs doing" />
      </FormField>
      <FormField label="Status">
        <Select value={statusOption} onValueChange={(o) => o && set('status', o.value as Status)}>
          <SelectTrigger>
            <SelectValue placeholder="Choose a status" />
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS.map((o) => (
              <SelectItem key={o.value} label={o.label} value={o.value} />
            ))}
          </SelectContent>
        </Select>
      </FormField>
      <FormField label="Due date" hint="Year, month, and day, like 2027-02-27." error={dateError}>
        <Input ref={dateRef} value={draft.due} onChangeText={(v) => set('due', v)} placeholder="2027-02-27" autoCapitalize="none" />
      </FormField>
      <FormField label="Notes">
        <Textarea value={draft.notes} onChangeText={(v) => set('notes', v)} placeholder="Anything the owner should know" />
      </FormField>
      <RadioGroup label="Priority" value={draft.priority} onValueChange={(v) => set('priority', v as Priority)} options={PRIORITIES} />
      <Checkbox checked={draft.notifyOwner} onCheckedChange={(v) => set('notifyOwner', v)} label="Notify the owner" description="Demo setting: no message is sent." />
      <Switch checked={!!draft.remind} onCheckedChange={(v) => set('remind', v)} label="Remind me the day before" description="Demo setting: no reminder is sent." />
      <View className="flex-row flex-wrap gap-2">
        <Button onPress={save} loading={status === 'saving'}>
          {isNew ? 'Add task' : 'Save'}
        </Button>
        <Button
          variant="secondary"
          onPress={() => {
            // Cancel puts the fields back to the task as it was. A new task's draft closes in the parent.
            setDraft(item);
            setTried(false);
            setStatus('idle');
            onCancel();
          }}
          disabled={status === 'saving'}>
          Cancel
        </Button>
        {isNew ? null : (
          // ml-auto at every width: on a phone, Delete sits apart from Cancel, so a slip lands on neither.
          <Button variant="destructive" icon={Trash} onPress={() => onDelete(item)} disabled={status === 'saving'} className="ml-auto">
            Delete
          </Button>
        )}
      </View>
    </Card>
  );
}

/** The matched part of a result, in bold with an underline (in the highlight color on the web). */
function Match({ text, query }: { text: string; query: string }) {
  const at = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <Text className={cn('font-bold text-ink underline', Platform.select({ web: 'decoration-highlight underline-offset-[3px]' }), slot('search.mark'))}>
        {text.slice(at, at + query.length)}
      </Text>
      {text.slice(at + query.length)}
    </>
  );
}

/** How long the demo search "loads", so the skeleton rows show. Nothing is sent. */
const SEARCH_MS = 350;

/** Tasks and owners that match the search. Choosing a task opens it in the editor. */
function SearchResults({ query, items, onOpen }: { query: string; items: DemoItem[]; onOpen: (id: string) => void }) {
  const q = query.trim();
  // The skeleton shows once, when the card opens. Later keystrokes keep the results steady: a skeleton on
  // every keystroke made the results flicker while a person typed.
  const [loading, setLoading] = React.useState(true);
  React.useEffect(() => {
    const t = setTimeout(() => setLoading(false), SEARCH_MS);
    return () => clearTimeout(t);
  }, []);
  const lower = q.toLowerCase();
  const found = items.filter((i) => i.name.toLowerCase().includes(lower)).slice(0, 5);
  const owners = [...new Set(items.map((i) => i.owner))].filter((o) => o.toLowerCase().includes(lower)).slice(0, 3);
  const row = 'min-h-11 flex-row items-center gap-3 rounded-sm px-2.5 py-2';
  return (
    <Card testID="dashboard-search" className="gap-2">
      <SectionHead title="Search" detail={`“${q}”`} />
      {loading ? (
        // Rows at the result row height, so the cards below move less when the results arrive.
        <LoadingRegion label="Loading results" className="gap-0.5">
          {['w-[70%]', 'w-[55%]', 'w-[40%]'].map((w) => (
            <View key={w} className={row}>
              <Skeleton className={cn('h-2.5 rounded-full', w)} />
            </View>
          ))}
        </LoadingRegion>
      ) : found.length + owners.length === 0 ? (
        <Text variant="muted" className="px-2.5 py-2">
          No tasks or owners match.
        </Text>
      ) : (
        <View className="gap-0.5">
          {found.map((i) => (
            <Pressable
              key={i.id}
              role="button"
              aria-label={`Open ${i.name}`}
              onPress={() => onOpen(i.id)}
              className={cn(row, Platform.select({ web: 'hover:bg-sunken' }), FOCUS_RING)}>
              <Icon as={Inbox} size={16} className="text-muted" />
              <Text className="flex-1 text-sm text-ink2">
                <Match text={i.name} query={q} />
              </Text>
              <Badge tone={STATUS[i.status].tone}>{STATUS[i.status].label}</Badge>
            </Pressable>
          ))}
          {owners.map((o) => (
            <View key={o} className={row}>
              <Icon as={User} size={16} className="text-muted" />
              <Text className="flex-1 text-sm text-ink2">
                <Match text={o} query={q} />
              </Text>
              <Text variant="muted" className="text-sm">
                Owner of {items.filter((i) => i.owner === o).length}
              </Text>
            </View>
          ))}
        </View>
      )}
      {/* effects.codeSamples: the same search as an API request, for a developer-tools app. Demo only: the page
          sends nothing. */}
      {SHOW_CODE_SAMPLES && !loading ? (
        <CodeBlock
          className="mt-2"
          label="The same search as an API request (demo, nothing is sent)"
          lines={[['GET /api/tasks?q=', { mark: encodeURIComponent(q) }], ['Accept: application/json']]}
        />
      ) : null}
    </Card>
  );
}

/** Archived tasks, with a way back. Empty, it says what the archive is for and offers the action. */
function ArchiveCard({
  archived,
  onArchiveDone,
  onRestore,
  className,
}: {
  archived: DemoItem[];
  onArchiveDone: () => void;
  onRestore: (item: DemoItem) => void;
  className?: string;
}) {
  return (
    <Card testID="dashboard-archive" className={cn('gap-2', className)}>
      <SectionHead title="Archive" detail={archived.length ? `${archived.length} ${archived.length === 1 ? 'task' : 'tasks'}` : undefined} />
      {archived.length === 0 ? (
        <EmptyState
          title="No archived tasks"
          description="Done tasks you archive wait here. You can restore them at any time."
          action={{ label: 'Archive done tasks', onPress: onArchiveDone }}
        />
      ) : (
        <View role="list">
          {archived.map((i) => (
            <View key={i.id} role="listitem" className="min-h-11 flex-row items-center gap-3 border-t border-border py-1.5">
              <Text className="flex-1 text-sm text-ink2">{i.name}</Text>
              <Button variant="ghost" size="sm" icon={RotateCcw} onPress={() => onRestore(i)} aria-label={`Restore ${i.name}`}>
                Restore
              </Button>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

/** An action that drops the editor's draft: open another task, start a new one, or archive the done tasks. */
type Pending = { kind: 'open'; id: string } | { kind: 'new' } | { kind: 'archive' };

const LG = theme.tokens.breakpoints.lg;
const REDUCE = '(prefers-reduced-motion: reduce)';

/**
 * True on the web from the lg breakpoint. There the search results and the editor sit in a right-hand column.
 * Below lg, and on iOS and Android at every width, the page is one column. On the web, matchMedia reads the
 * same width as the CSS breakpoint. The window width from React Native leaves out the scroll bar.
 */
function useTwoColumns() {
  // The hook re-renders the page when the window size changes.
  const { width } = useWindowDimensions();
  if (Platform.OS !== 'web') return false;
  if (typeof window === 'undefined' || !window.matchMedia) return width >= LG;
  return window.matchMedia(`(min-width: ${LG}px)`).matches;
}

export default function DashboardScreen() {
  const toast = useToast();
  const twoColumns = useTwoColumns();
  const [items, setItems] = React.useState(DEMO_ITEMS);
  const [query, setQuery] = React.useState('');
  const [filter, setFilter] = React.useState<Option>(ALL);
  const [selectedId, setSelectedId] = React.useState<string>(DEMO_ITEMS[1]?.id ?? '');
  const [draftNew, setDraftNew] = React.useState<DemoItem | null>(null);
  const [archived, setArchived] = React.useState<DemoItem[]>([]);
  const nextId = React.useRef(DEMO_ITEMS.length + 1);

  const selected = draftNew ?? items.find((i) => i.id === selectedId) ?? null;
  const visible = items.filter(
    // The query matches the name or the owner, like the search card, so both show the same items.
    (i) =>
      (filter?.value === 'all' || i.status === filter?.value) &&
      [i.name, i.owner].some((s) => s.toLowerCase().includes(query.trim().toLowerCase()))
  );

  const columns: Column<DemoItem>[] = [
    {
      key: 'name',
      label: 'Name',
      value: (r) => r.name,
      sortable: true,
      render: (r) => (
        <View className="flex-row items-center gap-2">
          <Pressable
            role="button"
            {...pressedState(r.id === selectedId && !draftNew)}
            onPress={() => openItem(r.id)}
            // The name is the only way to open the editor, so it keeps a 44 px touch target on a device.
            className={cn('rounded-sm', Platform.select({ default: 'min-h-11 justify-center', web: '' }), FOCUS_RING)}>
            <Text className={cn('text-sm font-medium text-ink', r.id === selectedId && !draftNew && 'underline')}>{r.name}</Text>
          </Pressable>
          {/* effects.recordNumbers: the selected row's number, the same chip as on the editor head. From md up only:
              a phone shows the rows as stacked items, where the chip crowded the name. */}
          {RECORDS && r.id === selectedId && !draftNew ? <RecordNumber value={recordNumber(r.id)} className="hidden md:flex" /> : null}
        </View>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      value: (r) => STATUS[r.status].label,
      sortable: true,
      // A row wrapper keeps the badge at its own width inside a web table cell (a block box).
      render: (r) => (
        <View className="flex-row">
          <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
        </View>
      ),
    },
    {
      key: 'owner',
      label: 'Owner',
      value: (r) => r.owner,
      sortable: true,
      // The initials are decorative: the name next to them is the cell's text.
      render: (r) => (
        <View className="flex-row items-center gap-2">
          <Avatar name={r.owner} size="sm" decorative />
          <Text className="text-sm text-ink">{r.owner}</Text>
        </View>
      ),
    },
    {
      key: 'updated',
      label: 'Updated',
      value: (r) => r.updatedAt,
      sortable: true,
      align: 'end',
      // effects.figures 'flap': the time sits on split-flap cells, like a departure board. Plain text otherwise.
      render: (r) => <Figure text={r.updatedLabel} size="sm" className="text-sm text-ink2" rowClassName="justify-end" />,
    },
  ];

  const saveItem = (saved: DemoItem) => {
    const before = items;
    // Math.max of no tasks is -Infinity: after "Archive done tasks" empties the list, start again from 0.
    const now = { ...saved, updatedAt: Math.max(0, ...items.map((i) => i.updatedAt)) + 1, updatedLabel: 'Just now' };
    setItems(draftNew ? [now, ...items] : items.map((i) => (i.id === now.id ? now : i)));
    setDraftNew(null);
    setSelectedId(now.id);
    toast.show(draftNew ? 'Task added (demo only, nothing was saved)' : 'Task saved (demo only, nothing was saved)', {
      tone: 'success',
      action: { label: 'Undo', onPress: () => setItems(before) },
    });
  };

  const archiveDoneNow = () => {
    const before = items;
    const beforeArchived = archived;
    const done = items.filter((i) => i.status === 'done');
    if (done.length === 0) {
      toast.show('No done tasks to archive.');
      return;
    }
    setItems(items.filter((i) => i.status !== 'done'));
    setArchived([...done, ...archived]);
    toast.show(`${done.length} done ${done.length === 1 ? 'task' : 'tasks'} archived (demo)`, {
      action: {
        label: 'Undo',
        onPress: () => {
          setItems(before);
          setArchived(beforeArchived);
        },
      },
    });
  };

  const restoreItem = (item: DemoItem) => {
    setArchived((a) => a.filter((i) => i.id !== item.id));
    setItems((all) => [item, ...all]);
    toast.show(`${item.name} restored (demo)`);
  };

  const deleteItem = (item: DemoItem) => {
    const before = items;
    const rest = items.filter((i) => i.id !== item.id);
    setItems(rest);
    setSelectedId(rest[0]?.id ?? '');
    toast.show('Task deleted (demo only, nothing was deleted)', {
      action: {
        label: 'Undo',
        onPress: () => {
          setItems(before);
          setSelectedId(item.id);
        },
      },
    });
  };

  // The editor reports whether its draft differs from the task. A ref, because only the next action reads it.
  const dirty = React.useRef(false);
  const onDirtyChange = React.useCallback((d: boolean) => {
    dirty.current = d;
  }, []);
  // The action that waits for the person to choose Discard or Keep editing.
  const [pending, setPending] = React.useState<Pending | null>(null);
  const keepRef = React.useRef<React.ComponentRef<typeof Pressable>>(null);
  // True when the action after Discard moves focus itself (to the Name field or the editor title).
  const ownFocus = React.useRef(false);
  // Web: the control the person used to ask for the action. The prompt has no trigger, so the dialog cannot
  // return focus on its own.
  const returnFocus = React.useRef<HTMLElement | null>(null);

  // One column: the editor sits below the table, so an action that opens it brings it into view.
  const scrollRef = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const sideRef = React.useRef<React.ComponentRef<typeof View>>(null);
  const titleRef = React.useRef<React.ComponentRef<typeof Text>>(null);
  const regionY = React.useRef(0);
  const sideY = React.useRef(0);
  const [reveal, setReveal] = React.useState({ count: 0, focusTitle: false });
  React.useEffect(() => {
    // Count 0 is the first render: the page never moves focus on load.
    if (reveal.count === 0) return;
    const title = titleRef.current;
    if (Platform.OS === 'web') {
      const side = sideRef.current as unknown as HTMLElement | null;
      if (reveal.focusTitle) (title as unknown as HTMLElement | null)?.focus({ preventScroll: true });
      side?.scrollIntoView({ block: 'start', behavior: window.matchMedia?.(REDUCE).matches ? 'auto' : 'smooth' });
      return;
    }
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (live) scrollRef.current?.scrollTo({ y: Math.max(0, regionY.current + sideY.current - 16), animated: !reduce });
    });
    // iOS and Android have no keyboard focus on a heading: the screen reader cursor moves to it.
    if (reveal.focusTitle && title) AccessibilityInfo.sendAccessibilityEvent(title, 'focus');
    return () => {
      live = false;
    };
  }, [reveal]);

  const run = (action: Pending) => {
    if (action.kind === 'archive') return archiveDoneNow();
    if (action.kind === 'open') {
      setDraftNew(null);
      setSelectedId(action.id);
    } else {
      setDraftNew(blankItem(`item-${nextId.current++}`));
    }
    // A new task's Name field takes focus itself, so only an opened task moves focus to the editor title.
    if (!twoColumns) setReveal((r) => ({ count: r.count + 1, focusTitle: action.kind === 'open' }));
  };

  /** Runs the action, or asks first when it would drop unsaved edits. */
  const guard = (action: Pending) => {
    const drops =
      action.kind === 'new' ||
      // Opening the task that the editor already shows drops nothing.
      (action.kind === 'open' && (action.id !== selectedId || !!draftNew)) ||
      // Archiving drops the draft only when it removes the task in the editor.
      (action.kind === 'archive' && !draftNew && selected?.status === 'done');
    if (dirty.current && drops) {
      if (Platform.OS === 'web') returnFocus.current = document.activeElement as HTMLElement | null;
      setPending(action);
    } else {
      run(action);
    }
  };

  const discard = () => {
    if (!pending) return;
    ownFocus.current = pending.kind === 'new' || (pending.kind === 'open' && !twoColumns);
    setPending(null);
    run(pending);
  };

  const openItem = (id: string) => guard({ kind: 'open', id });
  const startNew = () => guard({ kind: 'new' });
  const archiveDone = () => guard({ kind: 'archive' });

  return (
    <ScrollView ref={scrollRef} className={cn('flex-1 bg-canvas', slot('page'))} contentContainerClassName="mx-auto w-full max-w-7xl gap-6 px-4 py-6 md:px-8 md:py-8" {...PAGE_SCROLL_PROPS}>
      {/* Web only: on iOS, expo-router's Head needs a handoff origin in the app config. Without one it throws in
          development and shows an alert in a release build. */}
      {Platform.OS === 'web' ? (
        <Head>
          <title>Tasks (demo)</title>
        </Head>
      ) : null}

      <View className="gap-4 lg:flex-row lg:items-end">
        <View className="flex-1 gap-1">
          <View className="flex-row flex-wrap items-center gap-2">
            <Text variant="h1">Tasks</Text>
            <DemoBadge label="Demo data" />
          </View>
          <Text variant="muted">Everything your team is tracking this quarter. Select a task name to edit it.</Text>
        </View>
        <View className="flex-row flex-wrap items-center gap-2">
          {/* Phones: search takes its own row, and Actions and New task share the next one. */}
          <View className="basis-full md:min-w-56 md:flex-1 md:basis-auto lg:w-64 lg:flex-none">
            <SearchField value={query} onChangeText={setQuery} label="Search tasks" shortcut="/" />
          </View>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" icon={Ellipsis}>
                Actions
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuLabel>Demo actions</DropdownMenuLabel>
              {/* shortcut: a key cap and a key that runs the item while the menu is open (web, keyboard hints on). */}
              <DropdownMenuItem shortcut="e" onPress={() => toast.show('Export is not part of the demo.')}>
                Export as CSV
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {/* Archive keeps the tasks and offers Restore, so it is not styled as a delete. */}
              <DropdownMenuItem icon={Inbox} shortcut="a" onPress={archiveDone}>
                Archive done tasks
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button icon={Plus} onPress={startNew} shortcut="n" onShortcut={startNew}>
            New task
          </Button>
        </View>
      </View>

      {/* One column: the results show right under the search field, so a person sees them as they type. The
          query is empty when the static HTML renders, so this choice never differs between the HTML and the app. */}
      {query.trim() && !twoColumns ? <SearchResults query={query} items={items} onOpen={openItem} /> : null}

      <View testID="dashboard-stats" className="gap-3">
        <SectionHead title="This quarter" head="none" />
        {/* The band: a wide demo photo behind the stat tiles, from md up. No text sits on the photo: every figure is
            on its own opaque tile, so contrast stays the theme's token pairs in light and dark. The photo is
            decorative, so assistive technology skips it, and it dims in dark mode so it does not outshine the page.
            Phones show the tiles alone: a photo strip there added only noise and pushed the task list down. */}
        {/* The picture layer carries the frame (the theme's media slot), the clip, and the corners. Phones hide
            the layer, so a theme frame never wraps the bare tiles there. */}
        <View testID="dashboard-band" className="relative">
          <View testID="dashboard-band-picture" aria-hidden className={cn('absolute inset-0 hidden overflow-hidden rounded-lg bg-sunken md:flex', slot('media'))}>
            <Placeholder seed={BAND} fill label={BAND_PICTURE.label} photo={BAND_PICTURE.photo} dimInDark />
          </View>
          <View className="md:p-4 md:pt-20">
            {/* Phones: two tiles side by side, then one full width, so the task list starts on the first screen.
                From md the row is three equal tiles: md:min-w-0 md:basis-0 drop the phone minimum. */}
            {/* effects.statRow 'course': one card holds the three tiles, with a rule between them (top rule on
                the phone's full-width third tile). */}
            <StatRow>
              <StatCard flat={COURSE} className={cn('min-w-[40%] flex-1 p-3 md:min-w-0 md:basis-0 md:p-4', COURSE && TILE)} series={0} label="Open tasks" value={DEMO_STATS.open.value} change={DEMO_STATS.open.change} trend={DEMO_STATS.open.trend} meter={DEMO_STATS.open.meter} icon={CircleCheck} />
              <StatCard flat={COURSE} className={cn('min-w-[40%] flex-1 p-3 md:min-w-0 md:basis-0 md:p-4', COURSE && cn(TILE, 'border-l'))} series={1} label="Due this week" value={DEMO_STATS.dueThisWeek.value} change={DEMO_STATS.dueThisWeek.change} trend={DEMO_STATS.dueThisWeek.trend} meter={DEMO_STATS.dueThisWeek.meter} icon={TriangleAlert} />
              <StatCard flat={COURSE} className={cn('basis-full p-3 md:flex-1 md:basis-0 md:p-4', COURSE && cn(TILE, 'border-t md:border-l md:border-t-0'))} series={2} label="Completed in December" value={DEMO_STATS.completed.value} change={DEMO_STATS.completed.change} trend={DEMO_STATS.completed.trend} columns={DEMO_STATS.completed.columns} icon={TrendingUp} />
            </StatRow>
          </View>
        </View>
      </View>

      {/* The source order is the phone order: table, editor, archive. A person who picks a task on a phone sees
          the editor right under the table. From lg the web places the three in a grid: the table and the archive
          on the left, the editor on the right across both rows. The second row is 1fr, so the archive starts
          right under the table, however tall the editor is. iOS and Android keep one column at every width. */}
      <View
        testID="dashboard-region"
        onLayout={(e) => (regionY.current = e.nativeEvent.layout.y)}
        className={cn('gap-6', Platform.select({ web: 'lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:items-start' }))}>
        <Card testID="dashboard-items" kind="list" className={cn('gap-2', Platform.select({ web: 'lg:col-start-1 lg:row-start-1' }))}>
          {/* List cards have no padding so the table reaches the edges; the header brings its own (head flush). */}
          {/* The demo total follows local adds and archives, so "of N" changes with the list. */}
          <SectionHead head="flush" title="All tasks" detail={`Showing ${visible.length} of ${DEMO_TOTAL + items.length - DEMO_ITEMS.length}`}>
            <View className="w-44">
              <Select value={filter} onValueChange={(o) => setFilter(o ?? ALL)}>
                <SelectTrigger aria-label="Filter by status">
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  {[ALL, ...STATUS_OPTIONS].map((o) => (
                    <SelectItem key={o.value} label={o.label} value={o.value} />
                  ))}
                </SelectContent>
              </Select>
            </View>
          </SectionHead>
          {/* The card is the frame: the table keeps only a top rule under the header, not a box in a box. */}
          <DataTable
            className="rounded-none border-x-0 border-b-0"
            caption="Demo tasks"
            columns={columns}
            rows={visible}
            rowKey={(r) => r.id}
            // The row the editor shows gets a fill, so the selection reads at a glance (an underline alone did not).
            isSelected={(r) => r.id === selectedId && !draftNew}
            initialSort={{ key: 'updated', direction: 'descending' }}
            empty={{
              title: 'No tasks match',
              description: 'Try another search or status.',
              action: {
                label: 'Clear filters',
                onPress: () => {
                  setQuery('');
                  setFilter(ALL);
                },
              },
            }}
          />
        </Card>
        {/* One editor at every width: it keeps its place in the tree, so a draft survives a resize. */}
        <View
          ref={sideRef}
          testID="dashboard-side"
          onLayout={(e) => (sideY.current = e.nativeEvent.layout.y)}
          className={cn('gap-6', Platform.select({ web: 'scroll-mt-4 lg:col-start-2 lg:row-span-2 lg:row-start-1' }))}>
          {query.trim() && twoColumns ? <SearchResults query={query} items={items} onOpen={openItem} /> : null}
          {selected ? (
            <ItemEditor
              item={selected}
              isNew={!!draftNew}
              onSave={saveItem}
              onCancel={() => setDraftNew(null)}
              onDelete={deleteItem}
              onDirtyChange={onDirtyChange}
              titleRef={titleRef}
            />
          ) : (
            <Card>
              <EmptyState title="No task selected" description="Choose a task name in the table to edit it." />
            </Card>
          )}
        </View>
        <ArchiveCard
          archived={archived}
          onArchiveDone={archiveDone}
          onRestore={restoreItem}
          className={Platform.select({ web: 'lg:col-start-1 lg:row-start-2' })}
        />
      </View>

      {/* Picking another task, starting a new one, or archiving the task in the editor asks first when the draft
          has unsaved changes. Keep editing is the safe choice: it takes focus, and Escape, the close button, or a
          press on the scrim does the same. On the web, focus then goes back to the control the person used. */}
      <Dialog open={!!pending} onOpenChange={(open) => (open ? undefined : setPending(null))}>
        <DialogContent
          testID="dashboard-discard"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (keepRef.current as unknown as HTMLElement | null)?.focus();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const back = returnFocus.current;
            returnFocus.current = null;
            if (ownFocus.current) {
              ownFocus.current = false;
              return;
            }
            // A control that is gone (a closed menu's item) leaves focus with the editor title instead.
            if (back?.isConnected) back.focus();
            else (titleRef.current as unknown as HTMLElement | null)?.focus();
          }}>
          <DialogHeader>
            <DialogTitle>Discard unsaved changes?</DialogTitle>
            <DialogDescription>
              {pending?.kind === 'archive'
                ? 'Archiving removes the task you are editing. Your changes to it will be lost.'
                : 'Your changes to this task are not saved. They will be lost.'}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button ref={keepRef} variant="secondary" onPress={() => setPending(null)}>
              Keep editing
            </Button>
            <Button variant="destructive" onPress={discard}>
              Discard
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ScrollView>
  );
}
