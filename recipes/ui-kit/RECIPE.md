# UI kit

Recipe ID `ui-kit`, version `0.12.1`.

Version 0.12.1 tells you to commit `pnpm-lock.yaml` with `client/package.json` (see [Dependencies](#dependencies)). The app's Docker build and CI install with a frozen lockfile. The kit code does not change.

Version 0.12.0 lets each theme set its own type scale and density. Before this version, all themes used the same text sizes and spacing.

- `Tokens.type` sets the size and the line height of each text class, `text-xs` to `text-7xl`. Without it, the classes keep the Tailwind default sizes.
- `Tokens.density.space` multiplies the padding, margin, and gap steps, for example `p-4` and `gap-3`. Heights and widths do not change, so iOS and Android keep their 44 pt touch targets.
- `Tokens.density.control` sets the height of buttons, inputs, selects, the search field, and the combobox on the web (classes `h-control` and `h-control-sm`). The defaults are 40 px and 36 px, the heights before this version.
- On the web below the `md` breakpoint, inputs, the search field, and the combobox use 16 px text. iOS Safari zooms into a field with smaller text, and a dense theme sets `text-base` under 16 px.
- `client/src/components/ui/theme/scale.test.ts` checks the active theme: no text under 12 px, sizes that grow from `text-xs` to `text-7xl`, line heights of at least 1.3 times the size up to `text-lg`, and web controls of 32 px or more.
- This version adds one shared edit to `client/tailwind.config.ts` (step 1 in [Shared edits](#shared-edits)). Record the file as `"kind": "shared"` in `.recipes/installed.json` and change its `sha256`.

To update from 0.11.0, replace `button.tsx`, `input.tsx`, `select.tsx`, `search.tsx`, and `combobox.tsx` in `client/src/components/ui/components/`, and `types.ts` in `client/src/components/ui/theme/`. Add `scale.ts` and `scale.test.ts` to `client/src/components/ui/theme/`. Then make the `tailwind.config.ts` edit. An app with no `type` or `density` tokens looks the same as before.

Version 0.11.0 adds the signature details from the approved theme preview. Each detail is off by default, and a theme turns it on in its skin. See [Signature details](#signature-details).

- Nav counts: a nav item can show a count, for example 7 tasks due this week. The link name says the count.
- `CardHead`: the title row of a card. A theme can style it as a bar or a rule (slot `card.header`).
- Record numbers (`effects.recordNumbers`): the selected table row and the card that edits it show one record number.
- `CodeBlock`: a short block of code. Pages show a demo API request when the theme sets `effects.codeSamples`.
- Menu key caps: a menu item can take a single-key shortcut, shown as a key cap when the theme shows keyboard hints.
- Card options: `RadioGroup` takes `variant="cards"`, and an option can take a badge.
- `Figure` and split-flap cells (`effects.figures`): stat figures and table times can sit on split-flap cells.
- Tilt (`effects.tilt`), feed threads (`effects.feedThread`), and the `photo` feed composition.
- Three motion presets: `parallax` for content photos, `toast` for a toast pop, and `figures` for a split-flap flip.

Every new effect runs on the web first. iOS and Android get a plain fallback. Motion stops when the visitor asks for reduced motion. A theme that sets none of the new options looks as before, except for the nav counts that a page recipe adds (see below).

An app on 0.10.0 replaces the kit files `theme/types.ts`, `theme/head.tsx`, `motion/presets.ts`, `motion/motion.test.ts`, `components/card.tsx`, `components/dropdown-menu.tsx`, `components/radio.tsx`, `components/radio.web.tsx`, `components/toast.tsx`, `components/__tests__/components.test.native.tsx`, `placeholder/placeholder.web.tsx`, `shell/nav-link.tsx`, and `shell/shell.test.native.tsx`. It adds `components/figure.tsx`, `components/code-block.tsx`, `components/option-card.ts`, `motion/parallax.ts`, and `motion/parallax.web.ts`. The app owns `shell/nav-items.ts`: do not replace it. Edit only its `NavItem` type line, as in the kit file. Update the kit before you install a theme recipe at version 0.9.0, or the dashboard, feed, or pricing page at the version that uses these details.

Version 0.10.0 adds shared section backgrounds and motion presets. A theme picks them in its skin. See [Backgrounds and motion](#backgrounds-and-motion).

- The `SkinEffects` type gets two optional fields: `backdrops`, a background kind for each page surface, and `motion`, the four motion presets. The new types are `BackdropKind`, `BackdropTone`, `BackdropSurface`, and `MotionPresets`. A theme that sets neither field looks and moves as before.
- `backdrop/section.tsx` adds `Section`, `BackdropLayer`, and `backdropFor(surface)`. `backdrop/paint.ts` fits the strength of each background to the theme palette, so text on it keeps WCAG AA.
- `motion/` adds `Reveal` (a fade in when content scrolls into view), `LIFT` (a hover lift class), and `usePageMotion` (a page transition). The app shell and the public-page shell call `usePageMotion`. `ActionCard` takes the lift.
- `KitHead` writes the hover lift CSS. The paper grain noise moves from `theme/head.tsx` to `backdrop/paint.ts`. The grain ground looks the same.
- iOS and Android get a plain fallback: no motion, and a static gradient, a faint photo, or the tone color in place of each background.

An app on 0.9.0 updates the kit files `theme/types.ts`, `theme/head.tsx`, `components/card.tsx`, `shell/app-shell.tsx`, and `shell/marketing-nav.tsx`, and adds the folders `backdrop/` and `motion/`. Do this before you install a theme recipe at version 0.8.0, or the landing, pricing, market, feed, or home page at the version that uses them. An app on 0.8.0 or 0.8.1 makes the 0.9.0 changes first.

Version 0.9.0 adds the skin slot `landing.feature.number`. It styles the large feature numbers (01 to 03) of the editorial landing: the face, the weight, the color, and the rule under them. The numbers are decoration, and screen readers skip them. A theme that sets a color keeps it at 3:1 on the canvas, the AA level for large text. Nothing changes for a theme that does not set the slot. Landing page 0.4.0 and theme 0.7.0 use the slot. An app on 0.8.1 updates the kit file `theme/types.ts`. An app on 0.8.0 makes the 0.8.1 changes below first.

Version 0.8.1 makes the kit pass `pnpm --filter client lint` (`expo lint`), which a generated app's CI runs. Before, the kit alone gave 9 lint errors from the React Compiler rules, and the app's CI failed. Behavior does not change. An app on 0.8.0 replaces these files:

- `components/overlay.tsx`: the native fade value is state, not a ref read during render.
- `components/combobox.tsx`: a new value from the parent resets the field text during render, not in an effect.
- `components/toast.tsx`: the focus and hover hold replaces its object, and does not change it in place.
- `components/shortcuts.web.ts`: the latest shortcut handler is stored after render, not during render.
- `shell/status-bar.tsx`: the screen focus is read with `useSyncExternalStore`, not copied into state in an effect.

Version 0.8.0 lets a theme choose the layout of the [chat page](../page-chat/RECIPE.md). Nothing else changes.

- The `Layout` type gets the optional field `chat`, with the type `ChatComposition`: `'thread'`, `'document'`, or `'spotlight'`. A theme without the field gets the thread layout. Chat page 0.4.0 reads the field.
- The kit adds four skin slots for the chat page: `chat.mark` (the assistant's mark), `chat.header` (the bar above the conversation), `chat.greeting` (the greeting on an empty chat), and `chat.chip` (a starter chip). Every slot has a default look from the theme tokens.
- The `chat.composer` slot now styles the message box area that stays at the foot of the chat page.

An app on 0.7.0 updates the kit file `theme/types.ts`. An app on 0.6.0 makes the 0.7.0 changes below first.

Version 0.7.0 adds the stat meter and stat chart from the approved theme preview, and slots for theme details that the first port left out.

- `Meter` in `components/meter.tsx` is a thin bar that shows a part of a whole under a stat figure, for example 26 of 42 items in progress. It has the progressbar role and a spoken label. The `warning` tone marks a part to act on, for example overdue items. A value above the whole fills the bar, and a whole of 0 draws an empty bar.
- `ColumnChart` in the same file is a small column chart under a stat figure. It is one image with a spoken label that gives the figures in words. A negative figure draws no column.
- `StatCard` takes the optional `meter` and `columns` props and draws them under the change line.
- The skin slots `stat.meter`, `stat.meter.fill`, `stat.meter.fill.warning`, `stat.meter.stop`, `stat.meter.stop.warning`, `stat.columns`, `stat.columns.bar`, and `stat.columns.bar.alt` style them. The skin effect `statMeter: 'route'` draws the meter as a transit line with stations. The skin effect `statColumns` sets how the columns take color: `ramp` (the default), `series`, `recent`, or `alternate`.
- The slot `search.mark` styles the matched text in search results.
- The slots `empty.icon` and `empty.icon.glyph` style the icon disc of an empty state only. Before, a theme could style that disc only with `icon.badge`, which every icon badge shares. Error states keep the kit style.
- The slot `button.ghost.label` styles the label of a ghost button only, for example an underline in a theme color.

Nothing changes for a theme that sets none of the new slots. An app on 0.6.0 updates the kit files `components/card.tsx`, `components/button.tsx`, `components/empty-state.tsx`, `components/__tests__/components.test.native.tsx`, and `theme/types.ts`, and adds `components/meter.tsx`, before it installs page-dashboard 0.5.0 or a theme recipe at version 0.5.0.

Version 0.6.0 gives the signed-in person one name and one set of initials in the whole app.

- `useAccountName()` in `shell/account-name.tsx` gives the display name that the person saved on the settings page, or the sign-in email until they save one. The account menu avatar and name use it. The settings and feed pages use it from their versions that need kit 0.6.0. Before, the account menu showed the email initials and the settings profile showed a demo name. The name is JavaScript memory only. The AppShell provides it, so sign-out, an account change, and a reload or restart drop it. On iOS and Android, the host checks the session when the app comes back to the foreground. If that check fails, for example offline, the host leaves the signed-in pages, and the name and the signed-in memory are dropped.
- The AppShell keys the signed-in memory and the account name on the account: `subjectKind` and `userId` from the host session, or the email from an older host. Before, the key was the email only, so a customer account and a Google account with the same email shared the memory.
- "Signed in as" in the account menu still shows the sign-in email.
- `Placeholder` takes `dimInDark`. It dims only the picture to 80 % in dark mode, and the "Demo image" badge keeps full contrast. Before, the dashboard and settings pages dimmed the whole placeholder, badge included.

An app on 0.5.0 updates the kit files `shell/account-menu.tsx`, `shell/app-shell.tsx`, `shell/index.tsx`, `shell/shell.test.native.tsx`, `placeholder/placeholder.tsx`, `placeholder/placeholder.web.tsx`, and `placeholder/placeholder.test.native.tsx`, and adds `shell/account-name.tsx`.

Version 0.5.0 fixes three faults that occur only on iOS and Android. Nothing changes on the web.

- A theme that tilts only the current page's nav row or tab pill (Gumdrop and Recess) no longer stops the app with "Couldn't find a LinkingContext context" when the person opens another page. Every nav row and tab pill now starts at `rotate-0`. The theme test now fails when a state slot (a slot name that ends in `.active`) adds a class that sets CSS variables, other than a rotate on those two slots.
- On Android, the active tab pill is round on every tab. Before, it was square on every tab except the first page.
- The status bar text now follows the surface under it, not the mode. The phone top bar, the top nav, and the public-page header set light or dark text, whichever has more contrast with their color. Before, a theme with a dark nav in light mode (for example Broadsheet, Departures, and Dispatch) showed dark text on the dark nav. On public pages, a strip in the header color now stays behind the status bar, so scrolled content no longer shows behind the clock on Android.

An app on 0.4.0 updates the kit files `shell/nav-link.tsx`, `shell/navs.tsx`, `shell/marketing-nav.tsx`, `theme/contrast.ts`, and `theme/theme.test.tsx`, and adds `shell/status-bar.tsx` and `shell/status-bar.test.native.tsx`. The kit now imports `expo-status-bar` and `expo-router/react-navigation`, which the Bootstrap host already has.

Version 0.4.0 adds the optional `photos` field to the `Theme` type, with the types `ThemePhoto` and `ThemePhotos`. A theme recipe sets it to give the dashboard band and the settings profile cover its own demo photos. A theme without the field keeps the drawn pictures there. Nothing else changes. An app on 0.3.0 updates the kit files `theme/types.ts` and `theme/theme.test.tsx` before it installs page-dashboard or page-settings `0.3.0`, or a theme recipe version that sets `photos`. Each theme guide names that version in its "Demo photos" section.

Version 0.3.0 adds an optional `photo` source to `Placeholder` and `Hero`, so a page can show a bundled photo in place of the drawn picture. Nothing else changes. An app on 0.2.0 updates the kit files `placeholder/placeholder.tsx`, `placeholder/placeholder.web.tsx`, `hero/hero.tsx`, `hero/effects.tsx`, and `hero/effects.web.tsx` before it installs the landing, market, feed, or pricing page.

Version 0.2.0 adds what the [chat page](../page-chat/RECIPE.md) needs: the skin slots `chat.bubble.user`, `chat.bubble.user.label`, `chat.bubble.assistant`, `chat.composer`, `chat.speaker`, and `chat.note`; the nav icon `chat`; and the icons `MessagesSquare`, `RotateCcw`, `SendHorizontal`, `Sparkles`, and `Square`. It also adds the slot `button.disabled`, which a theme sets when the kit's neutral well for a disabled primary button means something else in that theme, and the slot `nav.tab.label`, which styles only the phone tab-bar labels: with the Chat tab there are five tabs, and a wide label can need a smaller size there. It also adds the signed-in memory: `useSessionMemory(key)` in `shell/session-memory.tsx`, which the AppShell provides. A page keeps a value there while the person moves between signed-in pages. It is JavaScript memory only, keyed by the signed-in account, and sign-out, an account change, or a reload drops it. The AppShell now keeps the page mounted when its shape changes at 768 px (a resize or a rotation): only the navigation around the page changes, so a page keeps its work in progress. On the web, a toast's timer now waits while its action has keyboard focus or the pointer is on it (WCAG 2.2.1). `toast.show` now returns the toast's id, and `toast.dismiss(id)` closes that toast only if it is still on screen. A toast that closes by itself also lets go of its action. Nothing else changes. An app on 0.1.0 updates the kit files `theme/types.ts`, `icons.ts`, `components/button.tsx`, `components/toast.tsx`, `shell/nav-link.tsx`, `shell/app-shell.tsx`, `shell/index.tsx`, and the `NavIcon` type in `shell/nav-items.ts`, and adds `shell/session-memory.tsx`, before it installs the chat page.

Add a themed component kit to a Bootstrap Expo app. The kit runs on the web, iOS, and Android from one source. It includes buttons, fields, cards, tables, menus, dialogs, toasts, tabs, an app shell with side, top, and bottom navigation, a marketing shell, hero effects, image placeholders, and page metadata helpers.

Every theme recipe and page recipe needs this recipe. Install the kit first.

## Check the host app

Use a Bootstrap app with Google sign-in and the Expo Universal client in `client/`. The client uses Expo Router, React Native Web, and NativeWind. The frontend harness uses the same [public Bootstrap pin](../../tests/recipe_install/bootstrap.toml) as the install matrix. The kit uses a separate frontend harness and stays pending in the install matrix until it has a recorded install fixture.

The kit uses these host files and names. Check that each one exists before you install:

- `client/src/session`: the host `useSession` hook. The kit reads it and never wraps or replaces it.
- `client/src/design/appearance`: the host `useAppearance` hook and the `"appearance"` preference key.
- `client/src/design/tokens.ts`, `client/src/design/names.ts`, and `client/src/design/theme.ts`.
- `client/src/analytics/page-view`: the host `usePageView` hook. The landing and sign-in pages call it.
- `client/src/app/_layout.tsx` with `<Stack screenOptions={{ headerShown: false }} />` followed by `<PortalHost />`.
- `client/src/app/(app)/_layout.tsx` with the line `if (status === "signed_in") return <Slot />;`.
- `client/src/app/+html.tsx` with `{headNodes}` and the `webThemeCss` import.
- `client/src/components/page.tsx` with the `Page` function, which starts its body with `return (` and `<SafeAreaView className="flex-1 bg-canvas">`.
- `client/src/components/skip-link`: the host `SkipLink` with the `#main` target. The app shell renders it.
- A `jest` block in `client/package.json` that lists the four jest-expo platform projects, or uses the `jest-expo/universal` preset.

## Security

The kit changes no authentication, session, or data-access code.

- Sign-in, sign-out, and API calls go through the host `useSession` hook. The host keeps the session in an HttpOnly cookie and sends `X-CSRF-Token` on writes.
- The light, dark, or system choice uses the host `"appearance"` key. That key holds no auth state.
- On the web, the kit stores one preference in `localStorage`: `"kit.shortcuts"` is `"off"` when a person turns the single-key shortcuts off in the account menu (WCAG 2.1.4). It holds no auth state. The kit stores nothing else.
- `safeNextPath` rejects any `next` value that is not a same-app path. It is an extra check in front of the host and server checks.
- Fonts are files in the app. The kit loads no font CDN, no trackers, and no remote images.

## Files

Copy the files under [overlay](overlay/) into the app root. The recipe owns these paths:

- `client/src/components/ui/`: components, shells, hero, section backgrounds, motion presets, placeholder, SEO helpers, session helper, theme runtime, icons, and the test render helper.
- `client/src/themes/base/`: the neutral theme that the kit uses until a theme recipe is installed.
- `client/templates/PRODUCT.md`: the product template.

## Dependencies

Add these packages to `client/package.json` at these versions. Keep a version that the app already pins. Then run `pnpm install` from the app root. Do not run `npm install` in `client/`. The app is a pnpm workspace, and npm makes a second lock file. Commit `client/package.json` and `pnpm-lock.yaml` together. The app's Docker build and CI run `pnpm install --frozen-lockfile`, and they stop when the two files do not match.

| Package | Version |
| --- | --- |
| `@rn-primitives/avatar`, `checkbox`, `dialog`, `dropdown-menu`, `popover`, `radio-group`, `select`, `separator`, `switch`, `tabs`, `toggle`, `tooltip` | `1.5.2` |
| `@rn-primitives/portal` | `1.4.0` (the version the Bootstrap host pins; the kit was tested on it) |
| `class-variance-authority` | `0.7.1` |
| `expo-font` | `58.0.12` |
| `expo-linear-gradient` | `58.0.4` |
| `lucide-react-native` | `1.94.0` |
| `react-native-svg` | `15.16.0` |

## Shared edits

Make these edits on an app branch. Review any local changes first. The harness script `tools/frontend-harness/scripts/shared-edits.mjs` makes the same edits; keep the two in step.

1. `client/src/design/tokens.ts`: replace the file with a re-export of the active theme's tokens. Use relative paths, because `tailwind.config.ts` loads this file outside the app bundle:

   ```ts
   export { tokens } from "../themes/base/tokens";
   export type { Tokens } from "../components/ui/theme/types";
   ```

   The host Tailwind config then builds its color, radius, font, motion, breakpoint, and shadow classes from the theme.

   In `client/tailwind.config.ts`, add the theme's type scale and density (version 0.12.0). Add this import after the `tokens` import:

   ```ts
   import { tailwindScale } from "./src/components/ui/theme/scale";
   ```

   Then add this line after `boxShadow: tokens.shadow,` in `theme.extend`:

   ```ts
   ...tailwindScale(tokens),
   ```

   Without this edit, the web controls lose their height classes (`h-control`, `h-control-sm`).
2. `client/src/app/(app)/_layout.tsx`: wrap the signed-in `<Slot />` in `<AppShell>`. Import `AppShell` from `@/components/ui/shell`.

   In `client/src/components/page.tsx`, make the host `Page` frame defer to the shell. The shell already has the header, the skip link, and the main landmark (`id="main"`). Without this edit, a signed-in screen that uses `Page`, such as `/home`, shows a second header and a main landmark inside another. Add this at the start of the `Page` function body, and import `useInAppShell` from `@/components/ui/shell`:

   ```tsx
   if (useInAppShell()) {
     return (
       <ScrollView contentContainerClassName="grow">
         <PageTitle title={title} />
         <View className={cn("w-full max-w-3xl self-center gap-lg px-lg py-xl", className)}>{children}</View>
       </ScrollView>
     );
   }
   ```

   Inside the shell, `headerEnd` does not show. The account menu in the shell has the sign-out action.
3. `client/src/app/_layout.tsx`: wrap `<Stack ... />` and `<PortalHost />` together in `<KitRoot>`. Import `KitRoot` from `@/components/ui/theme/root`. Menus and dialogs then get the theme fonts on iOS and Android.
4. `client/src/app/+html.tsx`: add `<KitHead />` before `{headNodes}`. Import `KitHead` from `@/components/ui/theme/head`.
5. `client/package.json`: add the dependencies above. In each Jest platform project, keep the host settings and add:
   - the transform `"\\.mjs$": "babel-jest"`, because Lucide icons resolve to `.mjs` files;
   - the transform `"\\.woff2$": "jest-expo/src/preset/assetFileTransformer.js"`, because theme fonts ship as WOFF2 for the web;
   - `lucide-react-native` in the `transformIgnorePatterns` allow list. Keep `@rn-primitives` in the list. Add it if the host does not have it;
   - the module mapping `"^@react-native/assets-registry/registry$": "react-native/asset-registry"`, because React Native 0.88 has no `@react-native/assets-registry` and `react-native-svg` imports it on the web.

   If the app uses the `jest-expo/universal` preset, replace it with the four platform projects (`jest-expo/web`, `node`, `ios`, `android`). That preset does not pass top-level settings such as `setupFiles` to its projects.
6. `PRODUCT.md`: if the app has none, copy `client/templates/PRODUCT.md` to the app root. If one exists and does not mention `DESIGN.md`, add only this section and show the diff for review:

   ```md
   ## Design

   The frontend product design and visual style are in [DESIGN.md](DESIGN.md).
   ```

   Never replace an existing `PRODUCT.md`.
7. In `client/e2e/a11y.e2e.ts`, change the signed-in focus test to use the account menu. Replace the line that focuses the Sign out button with these lines:

   ```ts
   await expectFocusChange(page, page.getByRole("button", { name: /Account menu for/ }));
   await page.keyboard.press("Enter");
   await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
   ```

Record `client/e2e/a11y.e2e.ts` as a shared edit. Restore the previous test when you remove the shell.

Record the install in `.recipes/installed.json` as the [catalog README](../../README.md) describes. Use `"choices": {"session": "host"}`.

## Use the kit

- Import components from `@/components/ui/components/<name>` and icons from `@/components/ui/icons`.
- Read colors as Tailwind classes such as `bg-surface` and `text-ink`. Do not put hex colors in app code; the host design test rejects them outside token files.
- Change the look with a theme recipe, not by editing the kit. A theme sets tokens, fonts, skin slots, and default page compositions.
- `useTheme()` returns the active theme, its tokens, the resolved mode, and the palette.
- `Placeholder` draws a demo picture from a seed. Give it `photo`, such as `require('../../../assets/demo/x.webp')`, to show a photo in its place. The "Demo image" badge stays, and `label` becomes the alt text, so describe the photo. On the web the photo is an `img` element in the static HTML. `Hero` takes the same `photo` for the photo hero. A `null` photo keeps the drawn picture.

### Keyboard shortcut hints

Some controls have a single-key shortcut on the web: `/` focuses the search field, and `N` presses New item. The shortcuts work in every theme. They do not fire while focus is in a text field. A person can turn them off in the account menu.

Key caps that show these keys are off by default in every theme. A tool-style app, such as an ops console or an admin queue, can turn them on:

1. Open `client/src/themes/<theme-id>/skin.ts`.
2. In `effects`, set `keyboardHints: true`.
3. From the app root, run `pnpm --filter client typecheck` and `pnpm --filter client test`.

The key caps then show on the web at 768 px and wider. They never show on iOS, on Android, or on narrow screens. They hide while a person has turned the shortcuts off. Each theme styles its key caps with the `kbd` slot.

### Backgrounds and motion

Version 0.10.0 adds shared section backgrounds and motion presets. Each theme picks defaults that fit it. An app can change them in `client/src/themes/<theme-id>/skin.ts`, in `effects`.

#### Backgrounds

A background (a backdrop) draws behind a whole section. It draws on one of three tones:

| Tone | Base color | Text on it |
| --- | --- | --- |
| `page` | `canvas` | `ink`, `ink2`, `muted` |
| `sunken` | `sunken` | `ink`, `muted` |
| `hero` | `heroInk` | `onHero`, and the hero buttons |

The kinds:

| Kind | Web | iOS and Android |
| --- | --- | --- |
| `plain` | The tone color | The tone color |
| `gradient` | A soft band of a tint (`accentSoft`, or the first glow key on the hero tone) that fades out at the top and the bottom | The same band as a static gradient |
| `grain` | Paper noise from an inline SVG | The tone color |
| `dots` | A 20 px dot grid in `border`, or `onHero` on the hero tone | The tone color |
| `glow` | Two blurred pools in the theme's glow keys (`effects.glow`) | One static diagonal gradient |
| `photo` | A faint photo under a scrim in the tone color | The same |
| `mesh` | Four soft pools in `chart1` to `chart4`, one from each corner | One static diagonal gradient |

On the page tone, `Section` paints no color of its own, so the theme's page ground (`effects.ground`) shows under the background. On the web, a background on the page or sunken tone fades out over 80 px at the top and the bottom of its section. A section thus has no hard edge against the rest of the page. A background on the hero tone fills its band or panel to the edge.

The kit fits each background to the palette. `fitPaint()` in `backdrop/paint.ts` checks the colors that the background can show under text: the base, each pool, each pair of pools on top of each other, the darkest or lightest grain, and a black or white photo pixel under the scrim. It lowers the strength in 5% steps until every text color of the tone keeps 4.5:1 on each of them. On the hero tone, the primary button shape also keeps 3:1 and the secondary button label keeps 4.5:1. A theme with tight text contrast thus gets a fainter background, never unreadable text. The photo kind shows best on the hero tone, where the dark scrim lets more of the photo through.

To choose a background for a page surface, set `effects.backdrops` in the theme skin:

```ts
backdrops: { features: 'gradient', quote: 'dots', plans: 'gradient', band: 'grain', cta: 'glow' },
```

| Surface | Where | Tone |
| --- | --- | --- |
| `features` | The landing feature section | `page` |
| `quote` | The landing quote | `page` |
| `plans` | The pricing title and plans | `page` |
| `band` | The landing results band | `hero`, or `sunken` when `effects.band` is `'sunken'` |
| `cta` | The boxed landing call to action | `hero` |

A surface that is not set is plain. Keep `band` and `cta` plain when the theme's `band` or `cta.panel` slot paints another ground color, for example `bg-nav`. The fit assumes the tone's base color.

To put a background on a section of your own, use `Section`:

```tsx
import { Section } from '@/components/ui/backdrop/section';

<Section backdrop="glow" role="region" aria-label="Why teams switch" className="mx-auto w-full max-w-6xl gap-6 px-4 py-12">
  ...
</Section>
```

`Section` draws a full-width frame with the background, and puts `className` on the content inside it. Give it `surface` to use the theme's choice, or `backdrop` to choose the kind. `tone="hero"` also sets the `onHero` text and the hero button ground. For a ground that a component already paints, use `BackdropLayer` as its first child, with `relative` and `overflow-hidden` on the parent.

The kit contrast test (`backdrop/backdrop.test.tsx`) checks every kind on every tone for the active theme. It also fails when a theme picks a background that the fit turns below 30% strength, and when a theme puts a background on a band or panel that its slots repaint.

#### Motion

Set `effects.motion` in the theme skin. Each preset is `'none'` when it is not set.

| Preset | Values | What it does on the web |
| --- | --- | --- |
| `reveal` | `none`, `fade`, `fade-up` | Content that scrolls into view fades in. `fade-up` also rises 16 px. |
| `stagger` | `none`, `tight`, `loose` | Grid and list items that come into view together start 40 ms (`tight`) or 80 ms (`loose`) apart, at most 6 steps. |
| `lift` | `none`, `lift` | Cards that open something rise 3 px on hover. |
| `page` | `none`, `fade`, `rise` | A new page fades in. `rise` also rises 8 px. The first page of a visit never animates. |
| `parallax` | `none`, `subtle` | A content photo is 12% larger than its frame and slides inside it as the page scrolls. Only the photo moves: the text and the "Demo image" badge stay. Frames under 120 px tall keep the photo still. Version 0.11.0. |
| `toast` | `none`, `pop` | A new toast pops in with a small scale and spring. Version 0.11.0. |
| `figures` | `none`, `flip` | Split-flap cells (`effects.figures: 'flap'`) flip into place once, one cell after another. Version 0.11.0. |

The timing comes from the theme's `motion` tokens: `slow` for a reveal, `base` for a page, and `fast` for a lift.

To use the presets in a page of your own:

- Wrap a section in `Reveal` from `@/components/ui/motion/reveal`. Give each item of a grid or a list `stagger`.
- Add `LIFT` from `@/components/ui/motion/lift` to the classes of a card that opens something. Do not lift a card that does nothing when a person clicks it.
- The shells run the page transition. A page needs no change.

The motion rules:

- Motion runs on the web only. iOS and Android show the content at once. The native stack already moves between screens.
- When the visitor asks for reduced motion (`prefers-reduced-motion`), nothing moves.
- Motion never hides content. The static HTML shows every section. A section that is in view when the page opens shows as it is. Only a section that scrolls in later animates, once. The animation holds the start frame only while it runs, so content shows if the script, the observer, or the animation fails.
- The reveal and the page transition use the Web Animations API and one shared `IntersectionObserver`. The lift is CSS. The kit adds no animation library.
- The keyframes use the `translate` property, so they add to a tilt or a press squish that a theme sets. They do not replace it.
- The toast pop and the split-flap flip are CSS in `KitHead`, inside a `prefers-reduced-motion: no-preference` block. The parallax uses one shared scroll listener and sets a transform on the photo only.

### Signature details

Version 0.11.0 adds these details. Each one is off by default. A theme turns it on in `client/src/themes/<theme-id>/skin.ts`.

| Detail | Turn it on | Web | iOS and Android |
| --- | --- | --- | --- |
| Nav counts | A `count` on a nav item | A count beside the label, or a pill on the icon | The same |
| Card head | Slots `card.header` and `card.header.label` | A bar or a rule across the card top | The same. A dashed rule draws solid. |
| Record numbers | `effects.recordNumbers: true`, slot `card.header.selected` | A chip on the selected row (768 px and wider) and on the editor head | The same |
| Code samples | `effects.codeSamples: true`, slots `code`, `code.label`, `code.mark` | A demo API request under the search results | The same |
| Menu key caps | `effects.keyboardHints: true` | A key cap at the end of a menu item, 768 px and wider | None |
| Card options | `RadioGroup` with `variant="cards"`, slots `option.card` and `option.card.active` | Each option is a card | The same |
| Split-flap figures | `effects.figures: 'flap'`, motion `figures: 'flip'` | Cells, and a flip once on load | Cells, no flip |
| Tilt | `effects.tilt: 'alternate'` | Stat tiles and feed cards turn about 0.4 degrees, left and right in turn | Straight cards |
| Feed thread | `effects.feedThread: true` | A line between the avatars of a post and its reply | The same |
| Photo-first feed | `layout.feed: 'photo'` | The author line, the photo edge to edge, the actions, then the text | The same |
| Parallax | Motion `parallax: 'subtle'` | Content photos slide in their frames | Still photos |
| Toast pop | Motion `toast: 'pop'` | The toast pops in | No motion |

Nav counts:

- Give a nav item a `count` in `client/src/components/ui/shell/nav-items.ts`: `{ href: '/dashboard', label: 'Dashboard', icon: 'dashboard', count: { value: 7, label: 'due this week' } }`.
- The link name is the label, the figure, and the count label: "Dashboard, 7 due this week". The visible figure is hidden from screen readers, so they do not read it twice. A figure over 99 shows as "99+".
- The dashboard and feed page guides add demo counts. Replace each one with a live figure from the app, or delete it. A static count does not change when the data changes.
- Slots: `nav.count` (the count box), `nav.count.label` (the figure), and `nav.count.active` (the count on the current page's row, for example `hidden`).

Card head:

- Put `CardHead` first in a `Card`. In a card with no padding (`kind="list"`), set `flush` and give the head its own padding in `className`.
- A styled head reaches the card edges. Negative margins cancel the card's 16 px padding, and the head adds the same padding inside, so its text stays in place.
- Put `CARD_HEAD_LABEL` on the head's text. `card.header.label` must pass 4.5:1 on the head fill. For example, Departures uses `text-on-nav` on `bg-nav`, a kit contrast pair.

Split-flap figures:

- `Figure` from `components/figure.tsx` shows a figure as text, or on cells when the theme sets `effects.figures: 'flap'`. `StatCard` uses it.
- Screen readers read the whole figure once ("42", not "4, 2"). On the web, a screen-reader-only text holds the figure and the cells are hidden. On iOS and Android, the row has the figure as its label.

Menu key caps:

- Give `DropdownMenuItem` a `shortcut`, for example `shortcut="e"`. While the menu is open, the key runs the item and closes the menu.
- The key works only when the cap shows: the theme sets `keyboardHints`, and the person has not turned the shortcuts off. Without a cap, a letter keeps its usual menu meaning: it moves to the item that starts with that letter.

## Verify

The harness ran these commands on a Bootstrap fixture (commit `725bd96`, Expo mode, Google sign-in) with the kit and all seven page recipes installed. Run them from the app root. The app is a pnpm workspace, so do not run `npm` in `client/`.

```sh
pnpm install
pnpm --filter client typecheck
pnpm --filter client lint
pnpm --filter client test
pnpm --filter client export:web
pnpm --filter client exec expo export --platform ios --output-dir dist-ios
pnpm --filter client exec expo export --platform android --output-dir dist-android
```

All passed. `pnpm --filter client test` runs the web, Node, iOS, and Android Jest projects. It includes the theme contrast test, which checks that every text and background token pair meets WCAG 2.2 AA in light and dark mode.

The harness also ran browser checks on the web export with Playwright and axe: the sign-in gate, the shell at 390, 820, and 1440 px, the appearance choice after a reload, sign-out, and no WCAG 2.2 AA violations. Run the app's own `pnpm --filter client test:a11y` after install.

For version 0.4.0, the harness ran the same commands on the public Bootstrap pin `7896a13` with the kit, all nine page recipes, and each of the 20 theme recipes at the version that sets `photos`. The type check, the tests, the web export, and the browser checks passed for every theme. The iOS and Android exports passed with the Harbor theme. The theme test checks that the active theme's photos, when set, each have a file and an alt text, and that the band and the cover differ.

For version 0.5.0, the harness ran the same commands on the pin `7896a13` with the kit, all nine page recipes, and the Broadsheet, Gumdrop, and Recess themes. All passed, including the browser checks and all 296 harness flows in each theme. The iOS and Android exports passed with Gumdrop. The fixes were also checked on devices: an iOS simulator (iPhone, iOS 27.2) and an Android emulator (API 37), in light and dark mode:

- Gumdrop and Recess open all nine pages on iOS and Android. Before the fix, Dashboard, Settings, Feed, and Chat stopped with the LinkingContext error.
- The Android tab pill is round on every tab (Murmur).
- The status bar text is light on the dark Broadsheet nav and dark on the sign-in page. It follows the screen on top when the sign-in page opens over a public page and after Back.
- The public pages show the status bar strip after a scroll.

For version 0.8.0, see the Verify section of the chat page guide. The harness ran the type check, all 1282 tests, the web export, the host accessibility tests, the iOS and Android exports, and all 304 harness flows with each of the 20 theme options. All passed.

For version 0.7.0, the harness ran the same commands on the pin `7896a13` with the kit, all nine page recipes, and each of the 20 themes at version 0.5.0. For every theme, the type check, the tests, the web export, the browser checks, and all 296 harness flows passed. The iOS and Android exports passed with Harbor, Riso, Interchange, and Meridian. The kit tests check that a meter clamps its fill to the whole, that a whole of 0 gives an empty meter, and that a negative chart figure gives a column of height 0.

## Rollback

The kit adds no migration and changes no server state. Remove theme and page recipes first, because they import the kit. Then revert the kit commit, or undo the shared edits above and delete the owned paths. Remove the `ui-kit` entry from `.recipes/installed.json`. Keep `PRODUCT.md` if the team has written in it.
