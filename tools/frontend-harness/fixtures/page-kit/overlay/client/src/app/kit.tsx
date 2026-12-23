// Harness fixture: every kit component on one page, for keyboard, axe, and screenshot checks.
// All data is synthetic demo data.
import Head from 'expo-router/head';
import * as React from 'react';
import { Platform, ScrollView, View } from 'react-native';

import { Avatar } from '@/components/ui/components/avatar';
import { Badge, DemoBadge } from '@/components/ui/components/badge';
import { Button, IconButton } from '@/components/ui/components/button';
import { ActionCard, Card, CardContent, CardDescription, CardHeader, CardTitle, StatCard } from '@/components/ui/components/card';
import { Checkbox, RadioGroup, Switch } from '@/components/ui/components/choice';
import { Combobox } from '@/components/ui/components/combobox';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/components/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/components/dropdown-menu';
import { EmptyState } from '@/components/ui/components/empty-state';
import { FormField } from '@/components/ui/components/form-field';
import { Input, Textarea } from '@/components/ui/components/input';
import { SearchField } from '@/components/ui/components/search';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, type Option } from '@/components/ui/components/select';
import { LoadingRegion, Skeleton } from '@/components/ui/components/skeleton';
import { DataTable, type Column } from '@/components/ui/components/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/components/tabs';
import { Text } from '@/components/ui/components/text';
import { ToastProvider, useToast } from '@/components/ui/components/toast';
import { Ellipsis, Plus, Settings, TrendingUp, Trash } from '@/components/ui/icons';

type Item = { id: string; name: string; status: string; owner: string; amount: number };

const ITEMS: Item[] = [
  { id: 'i1', name: 'Quarterly plan', status: 'Active', owner: 'Demo user A', amount: 1200 },
  { id: 'i2', name: 'Vendor review', status: 'Blocked', owner: 'Demo user B', amount: 340 },
  { id: 'i3', name: 'Launch checklist', status: 'Done', owner: 'Demo user C', amount: 980 },
];

const COLUMNS: Column<Item>[] = [
  { key: 'name', label: 'Name', value: (r) => r.name, sortable: true },
  { key: 'status', label: 'Status', value: (r) => r.status, sortable: true },
  { key: 'owner', label: 'Owner', value: (r) => r.owner },
  { key: 'amount', label: 'Amount', value: (r) => r.amount, sortable: true, align: 'end', numeric: true },
];

const TEAMS = [
  { value: 'north', label: 'North studio' },
  { value: 'south', label: 'South studio' },
  { value: 'east', label: 'East workshop' },
  { value: 'west', label: 'West lab' },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="gap-3">
      <Text variant="h2">{title}</Text>
      {children}
    </View>
  );
}

function ToastDemo() {
  const toast = useToast();
  return (
    <View className="flex-row flex-wrap gap-2">
      <Button testID="toast-trigger" variant="secondary" onPress={() => toast.show('Item saved', { tone: 'success' })}>
        Show toast
      </Button>
      <Button variant="ghost" onPress={() => toast.show('Item archived', { action: { label: 'Undo', onPress: () => {} } })}>
        Toast with action
      </Button>
    </View>
  );
}

function KitPage() {
  const [status, setStatus] = React.useState<Option>(undefined);
  const [team, setTeam] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState('');
  const [agree, setAgree] = React.useState(false);
  const [notify, setNotify] = React.useState(true);
  const [plan, setPlan] = React.useState('monthly');
  const [name, setName] = React.useState('');
  const [tableState, setTableState] = React.useState<'ready' | 'loading' | 'error'>('ready');
  const [menuOpenCount, setMenuOpenCount] = React.useState(0);

  return (
    <ToastProvider>
      {/* Web only: on iOS, expo-router's Head needs a handoff origin in the app config. */}
      {Platform.OS === 'web' ? (
        <Head>
          <title>Kit gallery (demo)</title>
          <meta name="robots" content="noindex" />
        </Head>
      ) : null}
      <ScrollView className="flex-1 bg-canvas" contentContainerClassName="mx-auto w-full max-w-5xl gap-10 px-4 py-8 md:px-8">
        <View className="gap-2">
          <View className="flex-row items-center gap-2">
            <Text variant="eyebrow">Kit gallery</Text>
            <DemoBadge />
          </View>
          <Text variant="display">Components</Text>
          <Text variant="lead">Every kit component in the active theme. All data on this page is demo data.</Text>
        </View>

        <Section title="Buttons">
          <View className="flex-row flex-wrap items-center gap-2">
            <Button icon={Plus}>New item</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="destructive">Delete</Button>
            <Button loading>Saving</Button>
            <Button disabled>Disabled</Button>
            <IconButton icon={Settings} label="Settings" />
          </View>
        </Section>

        <Section title="Cards and badges">
          <View className="gap-4 md:flex-row">
            <StatCard className="md:flex-1" label="Revenue" value="$12,480" change="+4.2% vs last week" trend="up" icon={TrendingUp} />
            <StatCard className="md:flex-1" label="Open items" value="38" change="-3 vs last week" trend="down" />
            <Card className="md:flex-1">
              <CardHeader>
                <CardTitle>Summary card</CardTitle>
                <CardDescription>A surface for one item.</CardDescription>
              </CardHeader>
              <CardContent>
                <View className="flex-row flex-wrap gap-2">
                  <Badge>Neutral</Badge>
                  <Badge tone="accent">Accent</Badge>
                  <Badge tone="success">Done</Badge>
                  <Badge tone="warning">Due soon</Badge>
                  <Badge tone="danger">Blocked</Badge>
                </View>
              </CardContent>
            </Card>
          </View>
          <ActionCard title="Import items" description="Bring in a CSV of demo items." icon={Plus} onPress={() => {}} />
        </Section>

        <Section title="Form">
          <Card className="gap-4">
            <FormField label="Item name" hint="Shown in lists and search." required>
              <Input value={name} onChangeText={setName} placeholder="Quarterly plan" />
            </FormField>
            <FormField label="Owner email" error="Enter an email address, like name@example.com.">
              <Input value="not-an-email" onChangeText={() => {}} />
            </FormField>
            <FormField label="Notes" disabled>
              <Textarea value="" onChangeText={() => {}} placeholder="Disabled field" />
            </FormField>
            <FormField label="Status">
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger testID="select-trigger">
                  <SelectValue placeholder="Choose a status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem label="Active" value="active" />
                  <SelectItem label="Due Friday" value="due" />
                  <SelectItem label="Done" value="done" />
                  <SelectItem label="Blocked" value="blocked" />
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Team">
              <View testID="combobox">
                <Combobox options={TEAMS} value={team} onValueChange={setTeam} placeholder="Type a team name" />
              </View>
            </FormField>
            <Checkbox checked={agree} onCheckedChange={setAgree} label="Send me a weekly summary" description="Demo setting only." />
            <Switch checked={notify} onCheckedChange={setNotify} label="Notifications" />
            <RadioGroup
              label="Billing period"
              value={plan}
              onValueChange={setPlan}
              options={[
                { value: 'monthly', label: 'Monthly' },
                { value: 'yearly', label: 'Yearly', description: 'Two months free.' },
              ]}
            />
          </Card>
        </Section>

        <Section title="Menu and dialog">
          <View className="flex-row flex-wrap gap-2">
            <DropdownMenu onOpenChange={(open) => open && setMenuOpenCount((n) => n + 1)}>
              <DropdownMenuTrigger testID="menu-trigger" asChild>
                <Button variant="secondary" icon={Ellipsis}>
                  Actions
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>Item</DropdownMenuLabel>
                <DropdownMenuItem>Edit</DropdownMenuItem>
                <DropdownMenuItem>Duplicate</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem tone="danger" icon={Trash}>
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Dialog>
              <DialogTrigger testID="dialog-trigger" asChild>
                <Button variant="secondary">Open dialog</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Archive this item?</DialogTitle>
                  <DialogDescription>You can restore it from the archive later.</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="ghost">Cancel</Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button>Archive</Button>
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </View>
          <Text variant="muted" testID="menu-open-count">
            Menu opened {menuOpenCount} times
          </Text>
        </Section>

        <Section title="Toast">
          <ToastDemo />
        </Section>

        <Section title="Search and tabs">
          <SearchField value={query} onChangeText={setQuery} label="Search items" />
          <Tabs value={tableState} onValueChange={(v) => setTableState(v as typeof tableState)}>
            <TabsList>
              <TabsTrigger value="ready">Ready</TabsTrigger>
              <TabsTrigger value="loading">Loading</TabsTrigger>
              <TabsTrigger value="error">Error</TabsTrigger>
            </TabsList>
            <TabsContent value={tableState}>
              <View testID="table">
                <DataTable
                  caption="Demo items"
                  columns={COLUMNS}
                  rows={ITEMS.filter((i) => i.name.toLowerCase().includes(query.toLowerCase()))}
                  rowKey={(r) => r.id}
                  state={tableState}
                  empty={{ title: 'No items match', description: 'Try another search.' }}
                  error={{ title: 'Items did not load', retry: () => setTableState('ready') }}
                />
              </View>
            </TabsContent>
          </Tabs>
        </Section>

        <Section title="Avatars, empty state, skeleton">
          <View className="flex-row items-center gap-3">
            <Avatar name="Demo User" size="sm" />
            <Avatar name="Avery Quinn" />
            <Avatar name="Sam" size="lg" />
          </View>
          <Card kind="list">
            <EmptyState title="No messages yet" description="Messages from your team show up here." action={{ label: 'Invite a teammate', onPress: () => {} }} />
          </Card>
          <LoadingRegion label="Loading activity">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </LoadingRegion>
        </Section>
      </ScrollView>
    </ToastProvider>
  );
}

export default KitPage;
