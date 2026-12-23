// The theme contract. A theme recipe exports one `Theme` from client/src/themes/<id>/index.ts.
import type { FontFamilyDefinition } from 'expo-font';
import type { ImageSourcePropType } from 'react-native';

/** Every color key a theme sets, for light and dark. The host token names come first. */
export const PALETTE_KEYS = [
  // Host token names (Bootstrap client/src/design/tokens.ts).
  'canvas',
  'surface',
  'sunken',
  'border',
  'ink',
  'ink2',
  'muted',
  'accent',
  'onAccent',
  'success',
  'warning',
  'danger',
  'info',
  'focus',
  'signinBg',
  'signinInk',
  'signinBorder',
  // Extra keys the themes add.
  'borderStrong',
  'accentHover',
  'accentSoft',
  'onAccentSoft',
  'highlight',
  'like',
  'nav',
  'onNav',
  'navActive',
  'onNavActive',
  'chart1',
  'chart2',
  'chart3',
  'chart4',
  // Ground for photo and grain heroes and CTA panels, dark in both modes, and the text on it.
  'heroInk',
  'onHero',
] as const;

export type PaletteKey = (typeof PALETTE_KEYS)[number];
export type Palette = Record<PaletteKey, string>;

/**
 * An optional color pair for primary buttons, separate from the accent (links, active marks, focus). Set
 * primary and onPrimary in both modes, or neither: without them, primary buttons use accent and onAccent.
 * primaryHover is the hover and press fill; without it, the button dims on hover.
 */
export type PrimaryPalette = { primary?: string; onPrimary?: string; primaryHover?: string };
export type Mode = 'light' | 'dark';

/** Same shape as the host tokens, with the theme's extra color keys. */
export type Tokens = {
  light: Palette & PrimaryPalette;
  dark: Palette & PrimaryPalette;
  radius: { sm: number; md: number; lg: number };
  space: { xs: number; sm: number; md: number; lg: number; xl: number; xxl: number };
  /** Font family names that the theme's `fonts` register. null means the system font. */
  font: { head: string | null; body: string | null; mono: string | null };
  motion: { fast: number; base: number; slow: number };
  shadow: { sm: string; md: string };
  /** Optional card shadows for dark mode. A tinted light-mode drop is invisible on a dark canvas. */
  shadowDark?: { sm: string; md: string };
  breakpoints: { md: number; lg: number };
  /** The theme's type scale (kit 0.12.0). Without it, the text classes use the Tailwind default sizes. */
  type?: TypeScale;
  /** The theme's density (kit 0.12.0). Without it, padding, gaps, and control heights use the defaults. */
  density?: Density;
};

/** The Tailwind text classes that a type scale sets: text-xs to text-7xl. */
export const TEXT_STEPS = ['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl'] as const;
export type TextStep = (typeof TEXT_STEPS)[number];
/** One step of a type scale: the font size and the line height, in px. */
export type TypeStep = { size: number; leading: number };
/**
 * Size and line height for each text class. The kit and the pages use text-sm for body text and labels, text-xs
 * for small print, text-base for inputs and lead text, and text-lg and up for headings.
 */
export type TypeScale = Record<TextStep, TypeStep>;

/**
 * Density multiplies the padding, margin, and gap steps (p-4, gap-3, and so on), and sets the height of web
 * controls. Heights, widths, and the 44 px touch targets on iOS and Android do not change.
 */
export type Density = {
  /** The factor for padding, margin, and gap steps. 1 is the default. Keep it from 0.75 to 1.25. */
  space: number;
  /** Web control heights in px: md for buttons, inputs, and selects; sm for small buttons. Defaults 40 and 36. */
  control: { md: number; sm: number };
};

/** photo (kit 0.11.0): photo-first cards, the author line, then the photo edge to edge, the actions, and the text. */
export type FeedComposition = 'cards' | 'compact' | 'magazine' | 'grid' | 'bubbles' | 'gallery' | 'ruled' | 'photo';
export type LandingComposition = 'photo' | 'center' | 'split' | 'editorial' | 'app';
/** Solid is the dark hero ground with no effect; the sign-in page uses it when a theme's hero is none. */
export type HeroKind = 'photo' | 'contour' | 'grain' | 'soft' | 'solid' | 'none';
export type MarketComposition = 'stays' | 'pins' | 'shop';
/**
 * The chat page layout. thread: a messenger, with a header bar and reply bubbles beside the assistant's mark.
 * document: replies as prose on the page and the person's turns as notes. spotlight: the theme's band photo opens
 * the page, and replies are cards.
 */
export type ChatComposition = 'thread' | 'document' | 'spotlight';

/** The theme's default composition for each page type, and its app navigation. */
export type Layout = {
  feed: FeedComposition;
  landing: LandingComposition;
  hero: HeroKind;
  market: MarketComposition;
  /** The chat page layout. Optional: without it the page uses thread. */
  chat?: ChatComposition;
  /** Side nav (icons only between md and lg), top nav, or an icon-only rail at every width from md. */
  nav: 'side' | 'top' | 'rail';
};

/** A bundled demo photo and what it shows, for screen readers. */
export type ThemePhoto = { source: ImageSourcePropType; alt: string };

/**
 * The theme's demo photos for the wide page pictures: the dashboard "This quarter" band and the settings profile
 * cover. The theme recipe ships the files and their credits in client/assets/themes/<id>/. A page with no photo for
 * a slot shows the kit's drawn picture.
 */
export type ThemePhotos = { band?: ThemePhoto; cover?: ThemePhoto };

/** Named places in the kit where a theme adds classes. The kit merges them after its base classes. */
export type SkinSlot =
  | 'page'
  | 'heading'
  /** Small headings (h3, h4) and stat figures, which use the head font at semibold. A one-weight head font sets font-normal here. */
  | 'heading.minor'
  | 'eyebrow'
  | 'button'
  | 'button.primary'
  | 'button.secondary'
  | 'button.ghost'
  | 'button.destructive'
  | 'button.label'
  /** A disabled primary button (a neutral well by default). Use it when the well means something else in the theme. */
  | 'button.disabled'
  /** Large buttons only (calls to action), for example a pill shape that app controls do not take. */
  | 'button.lg'
  /** Key caps for keyboard shortcut hints on the web. */
  | 'kbd'
  | 'card'
  | 'card.media'
  | 'card.stat'
  | 'card.action'
  | 'input'
  | 'badge'
  | 'badge.demo'
  /** Badge labels, for example uppercase stamp lettering. */
  | 'badge.label'
  | 'nav'
  /** The side rail only (full and icon-only), not the top bars that the nav slot also styles. */
  | 'nav.rail'
  | 'nav.item'
  | 'nav.item.active'
  /** A mark on the current page's nav row (ribbon, edge bar). Holds the whole shape: absolute position, size, color. */
  | 'nav.item.mark'
  /** The icon pill under the current bottom tab (rounded-full by default). */
  | 'nav.tab.pill'
  /** Phone table items (rows stacked as cards). Adds to table.row, so a theme can drop their card look only. */
  | 'table.item'
  /** The hero panel over a dark ground only (photo, grain, solid), for example a frosted panel. */
  | 'hero.panel.dark'
  /** The hero panel over a light effect only (contour, soft), for example a surface fill. */
  | 'hero.panel.light'
  /** Avatars (round by default), for example square or rounded-sm in a no-curves theme. */
  | 'avatar'
  /** Feed post actions (like, repost, save), and an action that is on: reaction pills. */
  | 'feed.action'
  | 'feed.action.active'
  /** The "N new posts" button above the feed (a pill by default). */
  | 'feed.notice'
  /** The active phone tab's pill, on top of nav.tab.pill (which every tab's pill takes). */
  | 'nav.tab.pill.active'
  /** The quote on the landing page, and the post text of a magazine feed. */
  | 'quote'
  | 'feed.body'
  /** Form field labels and table header labels: type only. */
  | 'field.label'
  | 'table.head.label'
  /** A switch that is on (accent by default). Keep the surface thumb at 3:1 against it. */
  | 'switch.on'
  /** Avatar initials, for an avatar slot that changes the fill (pick a contrast-tested pair). */
  | 'avatar.label'
  /** The toast message and action text: type only, the color stays on the toast pair. */
  | 'toast.label'
  /** The display headline (landing hero, pricing title), on top of heading: for example tighter tracking. */
  | 'heading.display'
  /** The landing closing call-to-action panel (heroInk). The kit adds a border in dark mode. */
  | 'cta.panel'
  /** Landing feature tiles and the app frame, on top of the card slot. */
  | 'landing.tile'
  /**
   * The large feature numbers (01, 02, 03) of the editorial landing, over their rule: face, weight, color, and
   * rule. They are decoration and screen readers skip them. Keep a color at 3:1 on the canvas (large text).
   */
  | 'landing.feature.number'
  /**
   * The save button on market pictures (a round surface button by default). Over pin pictures the kit adds a soft
   * drop so it keeps its shape on any picture.
   */
  | 'market.save'
  /** The featured pricing plan, and the trial panel under the plans. */
  | 'plan.featured'
  | 'pricing.trial'
  /** Prices: plan prices on pricing and item prices on the market. */
  | 'price'
  /**
   * Item titles (market listings, landing feature tiles, plan names, settings sections), on top of heading:
   * for example the body face, so a display face stays on page headings.
   */
  | 'heading.item'
  /** The landing hero headline only, on top of heading.display (which the pricing title also takes). */
  | 'hero.title'
  /** The pressed feed action's icon and count color, on the feed.action.active fill. */
  | 'feed.action.active.label'
  /** The "N new posts" label, on the feed.notice fill. */
  | 'feed.notice.label'
  /** The letter in the brand mark, on the brand.mark fill. */
  | 'brand.mark.label'
  /** A choice chip that is on (ink fill, canvas label by default), and its label: set both as a tested pair. */
  | 'chip.active'
  | 'chip.active.label'
  /**
   * A highlighted menu or select item (sunken by default). Write the classes with focus: and active:
   * prefixes, as the kit does, for example 'web:focus:bg-accent-soft active:bg-accent-soft'.
   */
  | 'menu.item.active'
  /** Tabs and segments (feed tabs, billing period): the active trigger, every label, and the active label. */
  | 'tabs.active'
  | 'tabs.label'
  | 'tabs.active.label'
  /** The switch track and its thumb (round by default). */
  | 'switch'
  | 'switch.thumb'
  /** The table row that the inspector edits (a sunken fill by default). */
  | 'table.row.selected'
  /** The full-width closing band of the photo and editorial landings (cta.panel is the boxed one). */
  | 'cta.band'
  // The faint picture behind the full-width closing band. 'hidden' drops it (a light heroInk turns muddy under it).
  | 'cta.band.picture'
  /** The frame of a content picture: landing feature pictures, market tiles and pins, and feed post pictures. */
  | 'media'
  /** Stat figures on the dashboard tiles and the landing app frame (after heading.minor). */
  | 'stat.value'
  /** Ghost button labels only, for example an underline in a theme ink (web: decoration color and offset). */
  | 'button.ghost.label'
  /** The empty-state icon disc (after icon.badge), for example a large round disc in a theme ink. Not error states. */
  | 'empty.icon'
  /** The glyph on the empty-state disc (text-on-accent-soft by default). Keep it at 3:1 on the disc. */
  | 'empty.icon.glyph'
  /** The matched text in search results (bold with an underline in the highlight color on the web). */
  | 'search.mark'
  /** The stat meter track (a thin sunken pill by default): height, shape, border, and a web pattern. */
  | 'stat.meter'
  /** The stat meter fill (highlight by default). A web pattern needs a solid color under it for iOS and Android. */
  | 'stat.meter.fill'
  /** The fill of a warning meter, for example overdue items (warning by default). */
  | 'stat.meter.fill.warning'
  /** The route stops when effects.statMeter is 'route': the ring color of the start and fill-head stops. */
  | 'stat.meter.stop'
  | 'stat.meter.stop.warning'
  /** The stat column chart row (44 px tall by default). */
  | 'stat.columns'
  /** Every column of the stat chart (highlight by default), for example square or dot-screen columns. */
  | 'stat.columns.bar'
  /** The columns that effects.statColumns 'recent' or 'alternate' marks. */
  | 'stat.columns.bar.alt'
  /** The current page's icon in the side and top nav (not the bottom tabs). Pair it with nav.label.active. */
  | 'nav.icon.active'
  /** Menu item labels. Write color changes with a focus prefix (web:group-focus:...) to pair with
   * menu.item.active; the label stays text-danger on danger items unless the theme overrides it. */
  | 'menu.item.label'
  /** Market chip labels in every state: type voice only (color comes from the chip state). */
  | 'chip.label'
  /** Warning badges and their label, for a theme that fills warning differently from danger. Use a token pair
   * that the theme's contrast test covers. */
  | 'badge.warning'
  | 'badge.warning.label'
  /** Danger badges and their label, for example a solid danger badge so the most severe status is the loudest. */
  | 'badge.danger'
  | 'badge.danger.label'
  /** The status ring of a roundel warning or danger badge (effects.badges 'roundel'). Set it when badge.warning or
   * badge.danger fills the badge with the tone color, so the ring stays visible (3:1) on that plate. */
  | 'badge.warning.ring'
  | 'badge.danger.ring'
  /** The radio control and its checked dot (round by default). Keep the focus ring visible: no clip-path. */
  | 'radio'
  | 'radio.dot'
  /** The checkbox box (6 px corners by default, so it never reads as a radio). */
  | 'checkbox'
  /** Feed posts in the bubbles composition (the chat bubble around each post). */
  | 'feed.bubble'
  /** Section labels in the nav (the rail's Appearance label). The color must pass 4.5:1 on nav. */
  | 'nav.section'
  /** Icon discs: landing feature icons and empty-state icons (round by default). */
  | 'icon.badge'
  /** The phone in the landing app frame (a rounded ink bezel by default). */
  | 'landing.device'
  /** The public header's sign-in button, and its label (for example text-on-nav-active on a nav-active fill). */
  | 'nav.cta'
  | 'nav.cta.label'
  /** The landing stats band, one stat, and its figure. */
  | 'band'
  | 'band.item'
  | 'band.figure'
  /** Nav labels (rail, top bar, and tab labels), and the label of the current page. */
  | 'nav.label'
  | 'nav.label.active'
  /** Phone tab-bar labels only, after `nav.label`. Five tabs leave about 70 px a label, so wide labels shrink here. */
  | 'nav.tab.label'
  /** The app name in the app nav, and the square initial mark beside it. */
  | 'brand'
  | 'brand.mark'
  | 'nav.bottom'
  | 'table'
  | 'table.header'
  | 'table.row'
  | 'dialog'
  | 'menu'
  | 'toast'
  | 'tabs'
  | 'chip'
  | 'hero.root'
  | 'hero.panel'
  /** Chat page: the person's message bubble and its text. The text must pass 4.5:1 on the bubble. */
  | 'chat.bubble.user'
  | 'chat.bubble.user.label'
  /** Chat page: the assistant's reply bubble (a surface with a border by default). */
  | 'chat.bubble.assistant'
  /** Chat page: the message box, with Send inside it, pinned at the foot of the page. */
  | 'chat.composer'
  /** Chat page: the "You" and "Assistant" labels above the bubbles (small muted text by default). */
  | 'chat.speaker'
  /** Chat page: the note under a reply that ended early ("Stopped before the end"). Lines up with `chat.speaker`. */
  | 'chat.note'
  /** Chat page: the assistant's mark beside its replies and in the header (an accentSoft square by default). */
  | 'chat.mark'
  /** Chat page: the header bar of the thread layout and the header strip of the spotlight layout. */
  | 'chat.header'
  /** Chat page: the greeting on an empty conversation (after the heading slot). */
  | 'chat.greeting'
  /** Chat page: the suggestion chips on an empty conversation (an outlined pill by default). */
  | 'chat.chip'
  /**
   * Nav counts (kit 0.11.0): the count beside a nav item, and its figure. In the side nav and the top nav it is
   * plain text in the label color by default. On the icon rail and the phone tabs it is a small accent pill on the
   * icon. nav.count.active styles the count on the current page's row, for example 'hidden' beside a lamp.
   */
  | 'nav.count'
  | 'nav.count.label'
  | 'nav.count.active'
  /**
   * The title row at the top of a card (CardHead, kit 0.11.0), for example a board bar in the nav color or a
   * dashed rule under the title. The kit stretches a styled head to the card edges. card.header.label styles its
   * title and detail text (pick a tested pair with the head fill).
   */
  | 'card.header'
  | 'card.header.label'
  /** The head of a card that shows the selected record (the dashboard editor), for example the selected-row fill. */
  | 'card.header.selected'
  /** The record number chip (effects.recordNumbers): mono text on the accent pair by default. */
  | 'record.number'
  | 'record.number.label'
  /** CodeBlock (kit 0.11.0): the block, its text, and the highlighted part (a query term). */
  | 'code'
  | 'code.label'
  | 'code.mark'
  /** Split-flap cells (effects.figures 'flap'): one cell, and the character on it. */
  | 'flap'
  | 'flap.label'
  /** A radio option drawn as a card (RadioGroup variant 'cards'), and the option that is chosen. */
  | 'option.card'
  | 'option.card.active';

/** Page ground patterns: small dots, large dots, a square grid, rectangular tiles, ruled lines, a halftone screen, or paper grain. */
export type Ground = 'plain' | 'dots' | 'pegboard' | 'grid' | 'grout' | 'lines' | 'halftone' | 'grain';

/**
 * Shared section backgrounds (kit 0.10.0). They draw behind a whole section, not behind one card.
 * - plain: the tone color only.
 * - gradient: a soft top-to-bottom wash into a tint (accentSoft on a light tone, the first glow key on hero).
 * - grain: paper noise (web). iOS and Android show the tone color.
 * - dots: a dot grid (web). iOS and Android show the tone color.
 * - glow: two blurred pools in the theme's glow keys (effects.glow).
 * - photo: a photo under a scrim in the tone color. The section text sits on the scrim.
 * - mesh: four soft pools in the chart colors, one from each corner.
 * The kit fits the strength of every kind to the theme palette, so text on it keeps WCAG AA (see backdrop/paint.ts).
 */
export type BackdropKind = 'plain' | 'gradient' | 'grain' | 'dots' | 'glow' | 'photo' | 'mesh';
/**
 * The base pair of a backdrop: page (canvas, with ink, ink2, and muted text), sunken (sunken, with ink and muted
 * text), or hero (heroInk, with onHero text).
 */
export type BackdropTone = 'page' | 'sunken' | 'hero';
/**
 * Page surfaces that take a backdrop. features, quote: the landing sections (page tone). plans: the pricing title
 * and plans (page tone). band: the landing stats band (its tone comes from effects.band). cta: the boxed landing
 * call to action (hero tone).
 */
export type BackdropSurface = 'features' | 'quote' | 'plans' | 'band' | 'cta';

/**
 * Motion presets (kit 0.10.0). Every preset runs on the web only, and only when the visitor allows motion.
 * Reduced motion, iOS, and Android show the content at once, with no movement. Content never waits on motion:
 * it is visible in the static HTML, and a failed script leaves it visible.
 */
export type MotionPresets = {
  /** Sections and items that scroll into view: none (default), fade, or fade-up (a fade and a 16 px rise). */
  reveal?: 'none' | 'fade' | 'fade-up';
  /** Card grids and lists: items that come into view together start one after another. none (default), tight (40 ms), or loose (80 ms). */
  stagger?: 'none' | 'tight' | 'loose';
  /** Cards that open something (action cards, home tiles) rise 3 px on hover. none (default) or lift. */
  lift?: 'none' | 'lift';
  /** A new page fades in (fade) or fades in with an 8 px rise (rise). none (default). The first page of a visit never animates. */
  page?: 'none' | 'fade' | 'rise';
  /**
   * Content photos slide a little inside their frame as the page scrolls (kit 0.11.0). none (default) or subtle
   * (the photo is 12% larger than its frame and moves up to 6% of the frame height). Text and badges never move.
   */
  parallax?: 'none' | 'subtle';
  /** A toast pops in: a small scale and spring when it shows (kit 0.11.0). none (default) or pop. */
  toast?: 'none' | 'pop';
  /** Split-flap cells (effects.figures 'flap') flip into place once, one after another (kit 0.11.0). none (default) or flip. */
  figures?: 'none' | 'flip';
};

/** Effects that classes cannot express on every platform. They name tokens, never colors. */
export type SkinEffects = {
  /** Primary buttons: a two-stop vertical fill, top to bottom, between two palette keys. */
  buttonFill?: [PaletteKey, PaletteKey];
  /** Shadow token for raised cards. */
  cardShadow?: 'none' | 'sm' | 'md';
  /** Shadow token for primary buttons. */
  buttonShadow?: 'none' | 'sm' | 'md';
  /**
   * A subtle pattern on the page background, on the web only. It draws in the border color (halftone in
   * the accent color, grain as noise), so it follows the mode. Plain or unset draws nothing. Give
   * { light, dark } for a different ground in each mode.
   */
  ground?: Ground | { light: Ground; dark: Ground };
  /** Hero glow colors for soft and grain heroes. Dark heroes use cool glows. */
  glow?: { light: [PaletteKey, PaletteKey]; dark: [PaletteKey, PaletteKey] };
  /**
   * Key caps that name keyboard shortcuts ("/" to search, "N" for a new item). They show on the web from the
   * md breakpoint. Off by default; true shows the caps, for example in a tool-style app. The shortcuts work
   * either way, and a person can turn them off in the account menu.
   */
  keyboardHints?: boolean;
  /** Uppercase headings. */
  headingCase?: 'none' | 'uppercase';
  /** Status badges: a tinted outline (default) or a solid fill in the tone color, like a stamp or a sticker. */
  badges?: 'outline' | 'solid' | 'roundel';
  /**
   * Press response for buttons and action cards on the web: none (default) or a small squish. The squish
   * runs only when the visitor allows motion.
   */
  press?: 'none' | 'squish';
  /**
   * A gradient border on cards and secondary buttons, between two palette keys (web only). Native keeps
   * the plain border. Pick keys that read at 3:1 on the canvas where the border is the only edge. With
   * three keys, the middle one holds from 40% to 60%, so the end colors sit only at the corners.
   */
  wire?: [PaletteKey, PaletteKey] | [PaletteKey, PaletteKey, PaletteKey];
  /** Stat tiles take their chart series color: a light wash and a swatch before the label. */
  statSeries?: boolean;
  /** The stat meter: a bar (default) or a route, a line with round stops at both ends and at the fill head. */
  statMeter?: 'bar' | 'route';
  /**
   * How stat chart columns take color: ramp (default, the highlight fades in from the oldest column), series
   * (the four chart colors in turn), recent (the last three columns, one quarter, take the alt slot), or alternate (every
   * other column takes the alt slot, over the ramp).
   */
  statColumns?: 'ramp' | 'series' | 'recent' | 'alternate';
  /** The landing stats band: on the dark hero pair (default) or on the sunken ground with ink text. */
  band?: 'hero' | 'sunken';
  /**
   * Primary buttons on a dark hero ground (heroInk). 'fill' (default) keeps the primary fill and adds an
   * onHero edge when the fill is under 3:1 against heroInk. 'inverse' draws heroInk text on onHero.
   */
  heroButton?: 'fill' | 'inverse';
  /** The toast surface: ink (default) or the nav pair, for example a navy toast that matches the rail. */
  toast?: 'ink' | 'nav';
  /**
   * The public page header: canvas (default) or the nav pair, so a theme whose app bar is a dark masthead
   * keeps it on the public pages. Labels use onNav, and the current page uses the nav label slots.
   */
  publicHeader?: 'canvas' | 'nav';
  /**
   * The dashboard stat row: separate cards (default) or one course, a single card with the tiles inside it
   * and a rule between them.
   */
  statRow?: 'cards' | 'course';
  /**
   * Demo picture colors: the theme palette (default), quiet neutrals that leave the accent out, or soft: the
   * theme inks on grounds without navActive (for a loud navActive plate such as gold or citron).
   */
  placeholder?: 'theme' | 'quiet' | 'soft';
  /**
   * Section backgrounds per page surface (kit 0.10.0). A surface that is not set is plain. Pages read them with
   * backdropFor(surface) from backdrop/backdrop.tsx. See BackdropKind for the kinds.
   */
  backdrops?: Partial<Record<BackdropSurface, BackdropKind>>;
  /** Motion presets (kit 0.10.0). Unset presets are none. See MotionPresets. */
  motion?: MotionPresets;
  /**
   * Record numbers (kit 0.11.0): the selected table row shows its record number in a chip, and the card that edits
   * it shows the same number on a head in the card.header.selected fill. Off by default.
   */
  recordNumbers?: boolean;
  /** Code samples (kit 0.11.0): pages show a short demo API request in a CodeBlock, for a developer-tools app. Off by default. */
  codeSamples?: boolean;
  /**
   * Figures (kit 0.11.0): stat figures and table times as plain text (default) or on split-flap cells, one cell a
   * character. Screen readers read the whole figure once. motion.figures adds the flip on the web.
   */
  figures?: 'plain' | 'flap';
  /**
   * Card tilt (kit 0.11.0): none (default) or alternate, stat tiles and feed cards turn a little left and right in
   * turn, like paper pinned to a board. Web only: iOS and Android keep the cards straight. A tilt is static, not motion.
   */
  tilt?: 'none' | 'alternate';
  /** Feed threads (kit 0.11.0): a line joins a post to the reply right under it, between the avatars. Off by default. */
  feedThread?: boolean;
};

export type Skin = {
  slots: Partial<Record<SkinSlot, string>>;
  effects: SkinEffects;
};

export type Theme = {
  id: string;
  name: string;
  /** One sentence on the theme's idea. */
  idea: string;
  tokens: Tokens;
  /** expo-font family definitions for the families that tokens.font names. */
  fonts: FontFamilyDefinition[];
  skin: Skin;
  layout: Layout;
  /** Demo photos for the wide page pictures. Leave it out to show the kit's drawn pictures there. */
  photos?: ThemePhotos;
  /**
   * Extra [text, background] token pairs that this theme's slots draw (for example a solid warning badge
   * label on its fill). The contrast test holds each pair to 4.5:1 in light and dark, like the kit pairs.
   */
  contrastPairs?: [PaletteKey, PaletteKey][];
};
