# Chat page

Recipe ID `page-chat`, version `0.4.2`.

Version 0.4.2 tells you to commit `pnpm-lock.yaml` with `client/package.json` (see [Dependencies](#dependencies)). The app's Docker build and CI install with a frozen lockfile. The page code does not change.

Version 0.4.1 makes the page pass `pnpm --filter client lint` (`expo lint`). Before, the chat files gave about 40 errors from the React Compiler rules, and a generated app's CI failed. Behavior does not change. These are the code changes:

- The saved conversation seeds the state once, at mount, without a ref.
- The latest messages, for Undo and the save when the page closes, are stored after each render, not during it.
- "Enter sends" reads the pointer type with `useSyncExternalStore`. It also follows a change of pointer, for example a trackpad added to a tablet.
- The status that a person heard on the last visit is state, not a ref.
- The message box gets its ref from a local `box`, not from a field of the hook result.

An app on 0.4.0 replaces `conversation.ts` and `parts.tsx`.

Add a signed-in chat page at `/chat` for the web, iOS, and Android. A person sends a message to the app's AI assistant, and the reply appears as the assistant writes it. The person can stop a reply, retry it, copy it, and clear the conversation.

Version 0.4.0 gives the page three layouts. The active theme chooses one (see [Choose a layout](#choose-a-layout)):

- `thread`: a header bar with the assistant's name, message bubbles, and a round message box.
- `document`: replies as prose on the page under an "Assistant" line, a tall message box, and a note that replies can be wrong.
- `spotlight`: the theme's band photo with a greeting card on an empty chat. In a conversation, the photo becomes a narrow strip behind the header, and replies are cards. A theme without a band photo gets the thread layout.

These changes apply to all three layouts:

- The page fills the height of the screen. The conversation scrolls, and the message box stays at the foot of the page. Send (or Stop) is inside the box. The page has no visible "Chat" heading. The heading stays for screen readers on the web, and the box keeps its "Message" name for screen readers.
- An empty chat shows a greeting and four starter prompts. A starter fills the box and sends nothing, as before.
- A reply that is being written ends in a caret. Retry is under the last reply, next to Copy. Clear chat is in the header (thread and spotlight) or above the conversation (document).
- The status line shows only a stop or a failure. "Replying…" and "Reply complete." go to screen readers only.
- On a phone, the page lifts the message box onto the open keyboard, and the conversation keeps its newest message in view. A drag on the conversation closes the keyboard. If the person scrolls up to read, a new reply does not pull the conversation down.
- The message box stays open while a reply streams. Before, it was read-only, and on a phone the keyboard closed at each Send.

An app on 0.3.x installs UI kit 0.8.0 first, then adds `conversation.ts`, `parts.tsx`, `thread.tsx`, `document.tsx`, `spotlight.tsx`, and `composition.ts`, and replaces `screen.tsx`, `keyboard.ts`, `reply-text.tsx`, and `chat.test.native.tsx`. The route, the transport, the server calls, and the session memory do not change.

Version 0.3.1 keeps the message box and Send above the phone keyboard on iOS and Android. Before, the keyboard covered Send after a tap on the message box or on a starter prompt. On Android it could cover the whole box. An app on 0.3.0 adds `keyboard.ts`, then replaces `screen.tsx` and `chat.test.native.tsx`. The web page does not change.

Version 0.3.0 removes the sample Item draft panel, because Bootstrap no longer includes an Items example. The page now calls only `POST /api/ai/chat`. It no longer calls `POST /api/ai/item-draft` or `POST /api/items`. The conversation fills the page width, up to 768 px. An app on 0.2.0 deletes `client/src/pages/chat/item-draft.tsx`, then replaces `screen.tsx`, `transport.ts`, `transport.test.ts`, and `chat.test.native.tsx`. Items that a person created with an earlier version stay in their account.

Version 0.2.0 reads each finished reply to a screen reader and adds Copy to each reply. It adds the package `expo-clipboard`. An app on 0.1.0 or 0.1.1 adds that package, then replaces `screen.tsx`, `reply-text.tsx`, and `chat.test.native.tsx`.

Version 0.1.1 renders the page's `<Head>` (the browser tab title) on the web only. On iOS, the expo-router `Head` needs a handoff origin in the app config. Without one, a development build stops with a render error, and a release build shows an alert. An app on 0.1.0 replaces `screen.tsx`.

Every theme styles the chat page through the UI kit.

## Check the host app

- Install the [UI kit](../ui-kit/RECIPE.md) `0.8.0` or later first. The page uses the kit's signed-in memory, chat slots, and icons, and the `layout.chat` field and chat slots that version 0.8.0 adds. An app on an earlier kit updates the kit files that the UI kit guide lists for each version up to 0.8.0. The page uses the host route group `client/src/app/(app)/`, which shows only signed-in pages.
- Install [ai-backend](../ai-backend/RECIPE.md) `0.5.0-prototype` or later. It serves `POST /api/ai/chat`. Version 0.5 also lets the phone app's credential call that route. With an earlier version, chat works on the web only. Chat works with every AI provider.
- The host session must have `apiStream`. Bootstrap commit `f8a5ab0` (public mirror `3e4eb94`) adds it to both session adapters in `client/src/session/` (web: cookie and `X-CSRF-Token`; iOS and Android: the phone app's token through `expo/fetch`). An app made from an earlier commit copies those session files from Bootstrap first. Without them, the typecheck fails on `apiStream`.

## Dependencies

Add this package to `client/package.json` at this version. Keep a version that the app already pins. Then run `pnpm install` from the app root. Do not run `npm install` in `client/`. The app is a pnpm workspace, and npm makes a second lock file. Commit `client/package.json` and `pnpm-lock.yaml` together. The app's Docker build and CI run `pnpm install --frozen-lockfile`, and they stop when the two files do not match.

| Package | Version |
| --- | --- |
| `expo-clipboard` | `58.0.4` (the version Expo SDK 58 lists) |

## Security

- The page never handles a credential. It calls the host `useSession().apiStream` only, and it writes nothing to the app's data. The host adds the cookie and the `X-CSRF-Token` header on the web, and the phone app's token on iOS and Android.
- The conversation stays in JavaScript memory only, in the kit's signed-in memory (`useSessionMemory`), keyed by the signed-in account. It stays while the person moves between signed-in pages, and when the window or a tablet crosses the 768 px layout change. Sign-out, an account change, or a reload drops it. On a phone, the host also drops it when it shows its connection page because the session check failed after the app came back. Clear chat drops it after the Undo toast closes. The page writes nothing to device storage and sends no analytics.
- Copy writes one reply to the system clipboard, only when the person presses it. The page never reads the clipboard.
- Replies are text. `reply-text.tsx` shows paragraphs, bullet and numbered lists, headings, `**bold**`, inline code, and fenced code blocks with React Native `Text`. It renders no HTML, links, images, or tool calls from the AI service. Other Markdown shows as the characters the AI service sent.
- The page reads only `delta`, `done`, and `error` events. Any other event, such as the `item_suggestion` event of the removed draft route, ends the reply with "The assistant sent a reply this page cannot read."
- The page checks the ai-backend limits before it sends (24 messages, 8000 characters per message, 16000 characters per conversation) and while it reads (8000 reply characters, 262144 characters on the wire). The server checks the same limits.
- On a 401, or a 403 with the detail `not_allowed`, the host session ends, and the page drops the conversation. Any other 403 (for example a failed CSRF check) leaves the person signed in. The page then keeps the conversation, puts the message back in the box, and says the app refused the request. It does not ask for a reload, because a reload clears the conversation. A 403 `native_route_not_allowed` on a phone means the ai-backend install did not list the AI routes for the phone app. The page then says that chat is not set up for the phone app.

## Files

Copy the files under [overlay](overlay/) into the app root. The recipe owns these paths:

- `client/src/app/(app)/chat.tsx`: the route.
- `client/src/pages/chat/screen.tsx`: chooses the layout.
- `client/src/pages/chat/conversation.ts`: the conversation state, sending, Stop, Retry, Clear chat, the limits, and the screen reader messages. All three layouts use it.
- `client/src/pages/chat/parts.tsx`: the parts that the layouts share: the message box, the turns, the reply actions, the starters, and the assistant's mark.
- `client/src/pages/chat/thread.tsx`, `document.tsx`, and `spotlight.tsx`: the three layouts.
- `client/src/pages/chat/composition.ts`: an app's own layout choice (see [Choose a layout](#choose-a-layout)).
- `client/src/pages/chat/keyboard.ts`: how far the phone keyboard covers the page.
- `client/src/pages/chat/reply-text.tsx`: the reply layout (paragraphs, lists, headings, bold, and code).
- `client/src/pages/chat/transport.ts`: the request, the NDJSON reader, and the limits.
- `client/src/pages/chat/transport.test.ts` and `chat.test.native.tsx`: the tests.

## Shared edits

1. `client/src/components/ui/shell/nav-items.ts`: add this entry above the line `// Recipe nav items go above this line.`:

   ```ts
   { href: '/chat', label: 'Chat', icon: 'chat' },
   ```

Record the install in `.recipes/installed.json` as the [catalog README](../../README.md) describes. Use `"choices": {"endpoint": "ai-backend"}`. Record `client/src/components/ui/shell/nav-items.ts` as `"kind": "shared"` with `"integration": "Shared edits 1"`, and `client/package.json` as `"kind": "shared"` with `"integration": "Dependencies"`. Other records, for example `ui-kit`, also list these files. In each of those records, change the file's `sha256` to the new hash.

## Theme the page

The kit gives the page ten slots. Every theme works with the defaults, which come from the theme tokens. A theme sets a slot in its `skin.ts` to change the look:

- `chat.bubble.user`: the person's message bubble (the accent color by default). In the document layout, the person's turn is a note in the sunken color, and this slot still applies.
- `chat.bubble.user.label`: the text in that bubble. Keep 4.5:1 contrast on the bubble.
- `chat.bubble.assistant`: the reply bubble in the thread layout and the reply card in the spotlight layout (the surface color with a border by default).
- `chat.speaker`: the "Assistant" line above a reply in the document and spotlight layouts (small uppercase text by default).
- `chat.note`: the note under a reply that ended early.
- `chat.composer`: the area at the foot of the page that holds the status line, the message box, and the room line.
- `chat.mark`: the assistant's mark, a square in the accent's soft color with a sparkle icon.
- `chat.header`: the bar above the conversation in the thread and spotlight layouts.
- `chat.greeting`: the greeting heading on an empty chat.
- `chat.chip`: a starter chip in the thread and spotlight layouts.

The kit's `button.disabled` slot also applies here: it styles Send while the box is empty.

The bubbles, cards, and message box use the theme's `lg` radius. A bubble has an `sm` corner toward the speaker's side. In the thread layout the message box is round. A theme with an `lg` radius under 8 px gets a box with the theme's corners.

## Choose a layout

The page has three layouts: `thread`, `document`, and `spotlight`. By default the page uses the active theme's choice (`theme.layout.chat`). A theme without that field gets `thread`. To fix one layout, set it in `client/src/pages/chat/composition.ts`:

```ts
export const override: ChatComposition | null = 'document';
```

The `spotlight` layout needs the theme's band photo (`theme.photos.band`). Without it, the page uses `thread`.

## Use the page

- On the web with a mouse or trackpad, Enter sends and Shift+Enter starts a new line. On a touch keyboard, Return starts a new line and the Send button sends.
- Stop ends a reply. On the web, Esc in the message box or on the page also stops it. Esc on another control does not, because it can close a menu or dialog.
- If a reply ends early with some text, the text stays with a note: "Stopped before the end" after Stop, or "Cut off before the end" after a failure. The person can send a new message, or press Retry to write the reply again. If no text came, the message goes back into the box, and Send sends it again. If a Retry brings no text, the earlier text, its note, and Retry come back, and the box keeps what the person typed.
- Leaving the page during a reply stops it, as Stop does. The conversation is there when the person comes back, scrolled to the newest message. A resize or a rotation across 768 px is not a page change: the reply continues, and an open Undo stays.
- Clear chat is in the header bar (thread and spotlight) or above the conversation (document), away from Send. It shows only when there is a conversation, and not while a reply streams. It clears the conversation and keeps the unsent message. On the web it puts focus in the message box. A toast offers Undo. Sending a new message closes that toast. When the toast closes, the cleared conversation is gone from memory.
- The message box counts against the room the conversation has left, not only the 8000-character message limit. A message that does not fit shows the reason under the box, and Send is off. Past 75 percent of the message or character limit, a line says how much room is left. When the conversation is full, that line says so in the danger color, and Send is off. The line is a live region, so a screen reader hears it.
- The status line is above the message box, which stays at the foot of the page while the conversation scrolls. It shows a stop or a failure, so a failure shows even when the person has scrolled up to read. "Replying…" and "Reply complete." are in the same line for screen readers only.
- On the web, focus returns to the message box after a reply only when focus was still in the message box area.
- Four starter prompts fill an empty message box on an empty chat. They send nothing until the person presses Send. They hide while the box has text.
- While a reply is written, the conversation keeps its newest text in view. If the person scrolls up more than 96 px from the end, the conversation stays where they put it. It follows again when they scroll back to the end. On iOS and Android, only the person's own drag counts as a scroll.
- The message box stays open while a reply is written, so the phone keyboard stays up. The person can type the next message, but Send is Stop until the reply ends. If a stop or a failure puts the message back in the box, a draft that the person typed meanwhile stays after it, after a blank line.
- On a phone, the page lifts the message box and Send onto the open keyboard: it adds padding equal to the part of the page that the keyboard covers. On iOS the lift moves with the keyboard. A window that already shrinks for the keyboard gets no padding. A drag on the conversation closes the keyboard.
- The status line is a polite live region on the web and Android. iOS VoiceOver hears it through an announcement, including when a reply is complete.
- A screen reader also hears each reply when it ends, as "Assistant:" and the reply text without the Markdown marks (WCAG 4.1.3). This includes a reply that ended early. On the web, a hidden polite live region holds that text. iOS VoiceOver hears the reply and the status in one announcement, so neither cuts off the other. Android TalkBack hears the reply through an announcement and the status through its live region. A reply that came back on a return to the page is not read again. A reply with the same text as the one before it is read again.
- Each finished reply has a Copy button under it. Copy puts the reply on the clipboard as the assistant wrote it, Markdown included. A toast says "Reply copied.", or "The reply could not be copied." when the browser or device refuses. A reply that is still being written has no Copy.

## Verify

Run these commands from the app root after install. The app is a pnpm workspace, so do not run `npm` in `client/`. `pnpm install` adds the package from [Dependencies](#dependencies).

```sh
pnpm install
pnpm --filter client typecheck
pnpm --filter client lint
pnpm --filter client test
pnpm --filter client export:web
pnpm --filter client exec expo export --platform ios --output-dir dist-ios
pnpm --filter client exec expo export --platform android --output-dir dist-android
```

For version 0.1.0, the harness ran them on a Bootstrap fixture (commit `f8a5ab0`, Expo mode, Google sign-in) with the kit, each of the 20 themes, and all eight pages. For versions 0.2.0 and 0.3.0, the harness ran them on public Bootstrap `5a0c41f` (private `3b8427e`) with the kit, the Harbor, Broadsheet, and Respawn themes, and all eight pages. The iOS and Android exports ran with Harbor. All passed. The browser flows ran the real page and host session against fake AI routes at 1440 and 390 px, in light and dark mode. They checked these points:

- A starter fills the box and sends nothing.
- Enter sends the conversation with the CSRF token and no Authorization header, and asks for NDJSON.
- The reply streams in, and focus returns to the message box.
- The finished reply is in a polite live region as "Assistant:" and the reply text. After a return to the page, that region is empty.
- Copy puts the reply on the clipboard, and the toast says so.
- The page shows no Item draft and sends requests only to `/api/ai/chat`.
- Esc on another control does not stop a reply.
- Stop puts the message back into the box and offers no Retry. Send then sends the same conversation again and empties the box.
- Esc stops a reply.
- A usage limit shows a plain message and offers no Retry. Clear chat starts over, keeps the unsent message, and puts focus in the box. Undo brings the conversation back.
- The conversation stays after a move to the Dashboard and back.
- The page stores nothing on the device.
- Axe finds no WCAG 2.2 AA violations with a reply and at rest.

For version 0.3.1, the harness ran the commands above on the pin `7896a13` with the kit, the theme recipe, and all nine page recipes, in the Relay and Gumdrop themes. All passed, including the iOS and Android exports and all 296 harness flows in each theme. The keyboard check ran in portrait with the Relay theme on an iOS simulator and on an Android emulator. Send stayed visible in each check with the keyboard open: after a starter prompt, with an empty box, with a long draft, with the starters back, and after a conversation. The landscape layout has unit tests only.

For version 0.4.0, the harness ran `node scripts/check.mjs <tree> --native` and `node scripts/flows.mjs <tree>` on the pin `7896a13`, with UI kit 0.8.0, theme 0.6.0, and all nine page recipes, in each of the 20 theme options. `check.mjs` runs the type check, the Jest projects for the web, Node, iOS, and Android, the web export, the accessibility test, and the iOS and Android exports. All passed in every option, with all 304 harness flows. The flows now also check that the page has its screen reader heading and that an empty chat shows the greeting. The chat tests render each of the three layouts, the fallback from `spotlight` to `thread`, the keyboard lift, and the scroll that follows the newest message.

The keyboard check ran in light mode on an iOS simulator (iPhone 18 Pro, iOS 27.2, software keyboard) and an Android emulator (API 37, 1080 x 2400), with Gumdrop (thread), Broadsheet (document), and Harbor (spotlight). The Android check used real taps and typed text. The iOS check focused the box and pressed Send through React, because the simulator has no command-line touch input. In each check, the keyboard opened on the empty chat, and the box and its Send or Stop button stayed above the keyboard while a reply streamed, after the reply, and after three more turns. The newest turn stayed in view. When the keyboard closed, the box went back to the foot of the page. The check found two faults, which this version fixes. First, the box was read-only while a reply streamed, so the keyboard closed at each Send. Second, on Android, a late scroll event from the page's own scroll to the end stopped the conversation from following the reply.

## Rollback

The page adds no migration and changes no server state. Revert the install commit, or delete the owned paths and remove the navigation entry. Remove the `page-chat` entry from `.recipes/installed.json`.
