# expo-contact-picker: manual install steps

The fixture copies the expo-contact-picker overlay to a new Expo Universal app from the public Bootstrap pin. Then it applies `host.patch`.

| File | Edit | Guide source |
| --- | --- | --- |
| `client/src/app/(app)/home.tsx` | Import `Link` from `expo-router`. Put a "Contacts" link to `/contacts` before "Sign out" in the page header. | "Link the screen" in `RECIPE.md`. |

No gaps are known. The guide gives the exact lines.

The pinned Bootstrap already anchors generated native projects in `client/.gitignore`.
