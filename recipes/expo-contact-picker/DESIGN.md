# Contact picker design

Use the Bootstrap client's design system: the tokens in `client/src/design/tokens.ts` through the NativeWind classes, and the shared `Button`, `Text` and `Page` components in `client/src/components/`. The screen adds no color, font or size of its own.

Headings use `Text` variant `h1` or `h2`. Field labels use `Text` variant `small`. Inputs follow the home screen's outlined input: `muted` border, `surface` fill, `focus` border on focus, and a 44-point minimum height. The method choice is a radio group of two buttons: the selected one is `primary` and the other is `secondary`. Keep method values visible without truncation. Errors use `text-danger` in a `role="alert"` container.

The screen uses `Page`, which supplies safe-area padding, scrolling and the header. The screen adds keyboard avoidance on iOS. The component selects one method and shows a review step before confirmation. It does not choose a default method, including when there is only one.

Keep manual entry available from the start and after cancellation or a picker failure. Contacts without phone or email methods are disabled in the native picker; cancel to enter a method manually. Clear draft state on completion, cancellation and unmount. The screen owns the confirmed value.
