// Icons the kit and pages use. Import each icon from its own module: the package barrel adds
// every icon to the web bundle. The host design test (tests/design.test.ts) fails any import from the
// barrel, type imports included, so the icon types below come from one icon module too.
import type { ComponentProps } from 'react';
import type ArrowRightIcon from 'lucide-react-native/icons/arrow-right';

/** Any Lucide icon component. Every icon module has the same type. */
export type LucideIcon = typeof ArrowRightIcon;
export type LucideProps = ComponentProps<LucideIcon>;

export { default as ArrowDown } from 'lucide-react-native/icons/arrow-down';
export { default as ArrowRight } from 'lucide-react-native/icons/arrow-right';
export { default as Bed } from 'lucide-react-native/icons/bed';
export { default as CircleHelp } from 'lucide-react-native/icons/circle-help';
export { default as Flag } from 'lucide-react-native/icons/flag';
// Image, Link, and Map get an Icon suffix so they do not hide the React Native Image, the router Link, or the JS Map.
export { default as ImageIcon } from 'lucide-react-native/icons/image';
export { default as LinkIcon } from 'lucide-react-native/icons/link';
export { default as MapIcon } from 'lucide-react-native/icons/map';
export { default as SlidersHorizontal } from 'lucide-react-native/icons/sliders-horizontal';
export { default as Smile } from 'lucide-react-native/icons/smile';
export { default as VolumeX } from 'lucide-react-native/icons/volume-x';
export { default as ArrowUpDown } from 'lucide-react-native/icons/arrow-up-down';
export { default as Bell } from 'lucide-react-native/icons/bell';
export { default as Bookmark } from 'lucide-react-native/icons/bookmark';
export { default as Check } from 'lucide-react-native/icons/check';
export { default as ChevronDown } from 'lucide-react-native/icons/chevron-down';
export { default as ChevronLeft } from 'lucide-react-native/icons/chevron-left';
export { default as ChevronRight } from 'lucide-react-native/icons/chevron-right';
export { default as ChevronUp } from 'lucide-react-native/icons/chevron-up';
export { default as CircleAlert } from 'lucide-react-native/icons/circle-alert';
export { default as CircleCheck } from 'lucide-react-native/icons/circle-check';
export { default as Ellipsis } from 'lucide-react-native/icons/ellipsis';
export { default as Heart } from 'lucide-react-native/icons/heart';
export { default as House } from 'lucide-react-native/icons/house';
export { default as Inbox } from 'lucide-react-native/icons/inbox';
export { default as LayoutDashboard } from 'lucide-react-native/icons/layout-dashboard';
export { default as LoaderCircle } from 'lucide-react-native/icons/loader-circle';
export { default as LogOut } from 'lucide-react-native/icons/log-out';
export { default as MapPin } from 'lucide-react-native/icons/map-pin';
export { default as MessageCircle } from 'lucide-react-native/icons/message-circle';
export { default as MessagesSquare } from 'lucide-react-native/icons/messages-square';
export { default as RotateCcw } from 'lucide-react-native/icons/rotate-ccw';
export { default as SendHorizontal } from 'lucide-react-native/icons/send-horizontal';
export { default as Sparkles } from 'lucide-react-native/icons/sparkles';
export { default as Square } from 'lucide-react-native/icons/square';
export { default as Minus } from 'lucide-react-native/icons/minus';
export { default as Monitor } from 'lucide-react-native/icons/monitor';
export { default as Moon } from 'lucide-react-native/icons/moon';
export { default as Newspaper } from 'lucide-react-native/icons/newspaper';
export { default as Plus } from 'lucide-react-native/icons/plus';
export { default as Repeat } from 'lucide-react-native/icons/repeat-2';
export { default as Search } from 'lucide-react-native/icons/search';
export { default as Settings } from 'lucide-react-native/icons/settings';
export { default as Share } from 'lucide-react-native/icons/share';
export { default as ShoppingBag } from 'lucide-react-native/icons/shopping-bag';
export { default as Star } from 'lucide-react-native/icons/star';
export { default as Sun } from 'lucide-react-native/icons/sun';
export { default as Menu } from 'lucide-react-native/icons/menu';
export { default as Tag } from 'lucide-react-native/icons/tag';
export { default as Trash } from 'lucide-react-native/icons/trash-2';
export { default as TrendingDown } from 'lucide-react-native/icons/trending-down';
export { default as TrendingUp } from 'lucide-react-native/icons/trending-up';
export { default as TriangleAlert } from 'lucide-react-native/icons/triangle-alert';
export { default as User } from 'lucide-react-native/icons/user';
export { default as X } from 'lucide-react-native/icons/x';
