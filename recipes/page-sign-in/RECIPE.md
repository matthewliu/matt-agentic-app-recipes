# Sign-in page

Recipe ID `page-sign-in`, version `0.2.0`.

Give the host sign-in screen at `/login` the theme's look. The page keeps the host behavior: Google sign-in through the host `signIn()`, a checked same-app `next` path, fixed text for each `?error=` code, and the `/login` page view.

Version 0.1.1 renders the page's `<Head>` (the browser tab title and the `noindex` tag) on the web only. On iOS, the expo-router `Head` needs a handoff origin in the app config. Without one, a development build stops with a render error, and a release build shows an alert. An app on 0.1.0 replaces `screen.tsx`.

Version 0.2.0 handles a server page in `next`, as the host login screen does. The backend can send a signed-in browser to `/login` with a page that the backend serves as `next`, for example the phone sign-in confirmation at `/auth/mobile/authorize`. The router cannot open that page. On the web, the screen now loads a `next` path that starts with `/auth/` as a full page. Other paths go through the router as before. A signed-in visitor now gets only the redirect, as on the host screen. The screen no longer shows "You are signed in. Opening the app." Version 0.2.0 needs the host file `client/src/session/server-page.ts`, which Bootstrap adds in public commit `205c2ec`. To upgrade from 0.1.x, replace `screen.tsx`, add `sign-in.test.web.tsx`, replace `sign-in.test.native.tsx`, and do shared edit 4.

## Check the host app

Install the [UI kit](../ui-kit/RECIPE.md) first. The page uses these host files:

- `client/src/app/login.tsx`: the host sign-in route. This recipe replaces its body.
- `client/src/session`: the host `useSession` hook (`signIn`, `refresh`, `status`).
- `client/src/session/server-page.ts`: the host `isServerPath` and `openServerPage`. Bootstrap adds this file in public commit `205c2ec`. An app made before that commit stays on recipe 0.1.1.
- `client/src/analytics/page-view`: the host `usePageView` hook.
- `client/assets/google-g.png`: Google's mark for the sign-in button.

## Security

This recipe touches the sign-in screen, which is an auth boundary. It changes only the screen.

- The host owns the provider flow, the session cookie on the web, and the secure store on iOS and Android. The page keeps no credentials and has no password form.
- The page passes `next` through `safeNextPath`, which allows only same-app paths. The host `signIn()` and the server's `/auth/login` check the path again. `safeNextPath` also refuses a value longer than 512 characters, a value that is still encoded after three decodes, and `/login` itself. Each of these goes to `/home`.
- A signed-in visitor goes to the checked `next` path. On the web, a checked path that starts with `/auth/` loads as a full page through the host `openServerPage` (`window.location.replace`). The check runs first, so an off-site value such as `//evil.example/auth/x` goes to `/home` and never loads as a full page. The backend page then does its own checks. For example, `/auth/mobile/authorize` checks the phone sign-in parameters and the browser session.
- The page is not indexed. `/login` is not in `PUBLIC_PAGES`, so the host sends `X-Robots-Tag: noindex` for it. The screen exports the host's `generateMetadata()`: the title `Sign in · <app name>` and `robots: { index: false }`. The route re-exports it, so `dist/login.html` has both without JavaScript.
- Error text comes from a fixed table for each `?error=` code. The page never shows text from the URL.
- The Google button uses Google's own mark and the host sign-in colors (`signinBg`, `signinInk`, `signinBorder`). Themes do not change those colors.

Review the diff of `client/src/app/login.tsx` with the person who owns the app's auth.

## Files

Copy the files under [overlay](overlay/) into the app root. The recipe owns `client/src/pages/sign-in/`: the screen and its tests.

## Shared edits

1. `client/src/app/login.tsx`: replace the file body with this line, so the host route renders the page screen:

   ```ts
   export { default, generateMetadata } from '@/pages/sign-in/screen';
   ```

2. `client/e2e/a11y.e2e.ts`: the host focus test finds the Google button by its name. The recipe button says "Continue with Google", as the other catalog sign-in recipes do. Change `page.getByRole("button", { name: "Sign in with Google" })` to `page.getByRole("button", { name: "Continue with Google" })`. If the app already changed that line, review the test by hand.

3. If the host ships `client/tests/login-logo.test.native.tsx`, keep its image size check. Import `render` from `@/components/ui/testing` so the test mounts the appearance and theme providers. Keep `screen` from `@testing-library/react-native`. In the Expo Router mock, keep `Redirect` and add a `Link` that returns its children. Make the assertion look for "Continue with Google".

4. If the host ships `client/tests/login-server-next.test.web.tsx`, import `render` from `@/components/ui/testing` in place of `@testing-library/react-native`. The recipe screen reads the theme, so the test must mount the appearance provider. Keep the rest of the test: the recipe screen passes the same checks.

Record the install in `.recipes/installed.json` as the [catalog README](../../README.md) describes. Record `client/src/app/login.tsx` and `client/e2e/a11y.e2e.ts` as shared files. Record `client/tests/login-logo.test.native.tsx` and `client/tests/login-server-next.test.web.tsx` if you edited them.

## Verify

Run these commands from the app root after install. The app is a pnpm workspace, so do not run `npm` in `client/`.

```sh
pnpm --filter client typecheck
pnpm --filter client lint
pnpm --filter client test
pnpm --filter client export:web
pnpm --filter client test:a11y
pnpm --filter client exec expo export --platform ios --output-dir dist-ios
pnpm --filter client exec expo export --platform android --output-dir dist-android
```

The harness ran them on a Bootstrap fixture (commit `725bd96`, Expo mode, Google sign-in) with the kit and this page only, and with all seven pages together. All passed. The browser checks confirmed that a signed-out visitor goes to `/login?next=...`, and found no WCAG 2.2 AA violations on `/login` in the signed-out, `?error=`, denied, unconfigured, error, and loading states.

Version 0.2.0 passed the Harbor harness checks with every page installed on the Bootstrap profile host. Type checking, unit tests, browser accessibility checks, and web, iOS, and Android exports passed. The host test `login-server-next.test.web.tsx` passed after shared edit 4.

A local FastAPI app with the themed page opened the phone sign-in confirmation on desktop and phone browser widths. The test approved consent, exchanged the return code, and read `/api/me` with the resulting native session. The test used a synthetic session and made no calls to Google.

Test real Google sign-in with a test account before release. The harness uses a fake backend and cannot check a live provider.

## Rollback

Restore the host `client/src/app/login.tsx`, the Google button line in `client/e2e/a11y.e2e.ts`, and any host login test you edited from the app commit before install, then delete `client/src/pages/sign-in/`. Remove the `page-sign-in` entry from `.recipes/installed.json`. Sessions are not affected.
