// Demo content for the home page. The page labels every surface that shows it "Demo". Replace it with your own
// data, or remove the sections that use it.
import type { LucideIcon } from '@/components/ui/icons';
import { Bell, CircleCheck, Heart, MessageCircle } from '@/components/ui/icons';

export type DemoFigure = { label: string; value: string; change: string; trend: 'up' | 'down' | 'flat' };

/** The "Today" summary. */
export const DEMO_TODAY: DemoFigure[] = [
  { label: 'Unread replies', value: '4', change: '2 since yesterday', trend: 'up' },
  { label: 'Events this week', value: '2', change: 'Next on Thursday', trend: 'flat' },
  // Fewer open tasks is good news, so the change is not shown in the "down" color.
  { label: 'Open tasks', value: '3', change: '1 fewer than last week', trend: 'flat' },
];

export type DemoActivity = { id: string; icon: LucideIcon; text: string; when: string };

/** Recent activity, newest first. */
export const DEMO_ACTIVITY: DemoActivity[] = [
  { id: 'a1', icon: MessageCircle, text: 'Priya replied to your post in Park Cleanup.', when: '20 min ago' },
  { id: 'a2', icon: Heart, text: 'Mo Bakery liked your photo.', when: '2 h ago' },
  { id: 'a3', icon: Bell, text: 'Your weekly summary is ready.', when: 'Yesterday' },
  { id: 'a4', icon: CircleCheck, text: 'You finished the task "Book the hall".', when: 'Monday' },
];
