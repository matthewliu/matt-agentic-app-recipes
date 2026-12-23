// Chat page: a conversation with the app's AI assistant. Replies stream in as text (see reply-text.tsx). The
// conversation logic is in conversation.ts; the page draws it in one of three layouts: thread, document, or
// spotlight. The theme names its layout (theme.layout.chat), and an app can fix one in composition.ts.
import * as React from 'react';

import { type ChatComposition, theme } from '@/components/ui/theme';
import { useSession } from '@/session';

import { override } from './composition';
import { useConversation } from './conversation';
import { DocumentLayout } from './document';
import { SpotlightLayout } from './spotlight';
import { ThreadLayout } from './thread';

export { STARTERS } from './conversation';

export type ChatScreenProps = {
  /** Use this layout. Defaults to the install override, then the theme layout, then thread. */
  composition?: ChatComposition;
};

export default function ChatScreen({ composition }: ChatScreenProps) {
  const { email } = useSession();
  // Another account gets a new, empty conversation.
  return <Conversation key={email ?? ''} account={email ?? ''} composition={composition ?? override ?? theme.layout.chat ?? 'thread'} />;
}

function Conversation({ account, composition }: { account: string; composition: ChatComposition }) {
  const chat = useConversation(account);
  // Spotlight needs the theme's band photo. A theme without one gets the thread layout.
  const photo = theme.photos?.band;
  if (composition === 'spotlight' && photo) return <SpotlightLayout chat={chat} photo={photo} />;
  if (composition === 'document') return <DocumentLayout chat={chat} />;
  return <ThreadLayout chat={chat} />;
}
