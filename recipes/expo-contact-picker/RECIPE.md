# Expo contact picker

Recipe ID `expo-contact-picker`, version `0.3.1` (approved pilot, native acceptance pending).

Version 0.3.1 tells you to commit `pnpm-lock.yaml` after `pnpm install`. The app's Docker build and CI install with a frozen lockfile. The recipe code does not change.

Let a person choose one phone number or email in the iOS system picker, review it in the app, and confirm it. A small local Expo module returns only the available name and chosen method. Android and the web use manual entry: the person types the value. All platforms keep manual entry and cancellation available. The screen receives the choice only after confirmation and decides what app action, if any, follows.

## Compatibility and scope

Use a Google app that Bootstrap generated with the Expo Universal client (`client/`). The install fixture uses the [public Bootstrap pin](../../tests/recipe_install/bootstrap.toml). It uses Expo 58.1.4, React Native 0.88.2, React 19.3.0, Expo Router 58.1, and TypeScript 6.0.

This recipe adds no npm dependency, no `expo-dev-client`, and no Expo upgrade. Its local pod targets iOS 16.4 or newer. Keep the host's deployment target if it is higher. Android and the web have no native module for this recipe.

This recipe adds no backend code, migration, setting, environment variable, endpoint, credential, or database connection. Browser, CLI/MCP and native app credentials keep their scopes. FastAPI remains the only database client. No other recipe is necessary.

The native callback returns `{ name, method: { kind, label, value } }`, where `kind` and `label` are `phone` or `email`. The name is empty when the required name keys are absent. JavaScript validates this shape and adds `source: "picker"`. Manual entry uses `source: "manual"`. Native code never rereads the contact store, enumerates contacts, requests broad access, serializes a contact, accesses an image, writes a file, or sends traffic. The recipe keeps drafts in memory. It contains no Facebook or WhatsApp integration.

The app must mount only one picker at a time. The screen unmounts it on completion, cancellation and sign-out. Keep contact values out of URLs, route parameters, logs and analytics. The app owns any later action and its confirmation. This recipe does not send a message or call an API.

## Native picker evidence

Apple documents `CNContactPickerViewController` as requiring no address-book grant. Its single `CNContactProperty` callback provides the chosen property and associated contact. The module accepts only phone/email keys, reads the name only when the name keys are available, and constructs the return object from those fields. It does not implement a whole-contact or multiple-selection callback. [Apple picker](https://developer.apple.com/documentation/contactsui/cncontactpickerviewcontroller), [single-property delegate](https://developer.apple.com/documentation/contactsui/cncontactpickerdelegate/contactpicker(_:didselect:)-1xfpt), [name-key availability](https://developer.apple.com/documentation/contacts/cncontact/arekeysavailable(_:))

The contact predicate opens the detail card, including for a contact with one method. The property predicate permits only phones/emails. Contacts with neither method are disabled; cancel to enter a value manually. UI display filtering is separate from the explicit return-object construction. The OS picker may display its own contact photos; the app module never reads or caches them. No claim is made about the OS Contacts app's internal cache. [Apple contact-selection predicate](https://developer.apple.com/documentation/contactsui/cncontactpickerviewcontroller/predicateforselectionofcontact), [displayed property keys](https://developer.apple.com/documentation/contactsui/cncontactpickerviewcontroller/displayedpropertykeys)

The old SDK 58 `expo-contacts/legacy` picker can cache a selected contact's image, so version 0.2.0 replaced it. `Contact.pickDetails` is documented for SDK 59 and is absent from the pinned SDK 58 types and native bindings. This implementation uses the SDK 58 Expo Modules API instead. [SDK 58 contacts](https://docs.expo.dev/versions/v58.0.0/sdk/contacts/), [SDK 59 contacts](https://docs.expo.dev/versions/v59.0.0/sdk/contacts/#pickdetailsfields), [Expo module API](https://docs.expo.dev/modules/module-api/)

## Install on an app branch

Record the catalog revision and app commit before you edit. Read the app's `DESIGN.md` and `client/src/design/tokens.ts`. Compare them with [this recipe's design notes](DESIGN.md).

Copy `overlay/` into the app root. Resolve any overlap with existing files first. The recipe owns these paths:

| Path | Purpose |
| --- | --- |
| `client/src/app/(app)/contacts.tsx` | The signed-in Contacts screen. It holds the confirmed value in screen state only. |
| `client/src/contact-picker/ContactPicker.tsx` | Picker action, manual entry, review and confirmation |
| `client/src/contact-picker/logic.ts` | Payload validation, manual validation and picker outcomes |
| `client/src/contact-picker/client.ts` | Native loading, cancellation and concurrent-attempt control |
| `client/src/contact-picker/native.ts` | Platform bridge entry |
| `client/src/contact-picker/index.ts` | Public component and callback types |
| `client/modules/contact-method-picker/package.json` | Local module identity, version and entry |
| `client/modules/contact-method-picker/expo-module.config.json` | iOS-only class registration |
| `client/modules/contact-method-picker/index.ts` | Optional native lookup |
| `client/modules/contact-method-picker/ios/ContactMethodPicker.podspec` | Local CocoaPods build settings |
| `client/modules/contact-method-picker/ios/ContactMethodPickerModule.swift` | System property picker and dismissal |
| `client/tests/contact-picker.test.ts` | Boundary, cancellation and manual-entry tests (all jest projects) |
| `client/tests/contact-picker-ui.test.native.tsx` | Screen tests: iOS fallback without the module, Android manual entry |

Shared integration:

1. The screen is in `(app)`, so the sign-in gate in `client/src/app/(app)/_layout.tsx` protects it. Do not move it out of `(app)`.
2. Expo autolinking searches `client/modules/` by default. If `client/package.json` sets `expo.autolinking.nativeModulesDir`, move the module to that folder or merge the setting. Do not replace a custom autolinking setting. Resolve any module-name collision before you copy.
3. Confirm `client/.gitignore` uses `/ios/` and `/android/`. Current Bootstrap writes those lines. If an older app has unanchored lines, add the leading slashes so Git keeps the module source. Check that `git check-ignore client/modules/contact-method-picker/ios/ContactMethodPickerModule.swift` prints nothing.
4. Add no contacts config plugin, `NSContactsUsageDescription`, contacts entitlement, Android contacts permission, setting or environment variable. A new install needs no edit to `client/package.json` or `client/app.json`.
5. Record version, catalog commit, app base commit, owned hashes and the shared edits in `.recipes/installed.json`. Use the [catalog format](../../README.md#record-and-update-a-recipe). Record `client/src/app/(app)/home.tsx` as a shared edit. Record `client/.gitignore` if you edited it.

### Link the screen

In `client/src/app/(app)/home.tsx`, import `Link` and put a Contacts link before Sign out in the page header:

```tsx
import { Link } from "expo-router";

<Page
  title={TITLE}
  headerEnd={
    <>
      <Link href="/contacts" asChild>
        <Button variant="ghost">
          <Text>Contacts</Text>
        </Button>
      </Link>
      <Button variant="ghost" onPress={() => void signOut()}>
        <Text>Sign out</Text>
      </Button>
    </>
  }
>
```

After confirmation, the screen shows the confirmed value with a **Done** action. **Done** and **Cancel** go back, or to `/home` when there is no history (for example after a reload on the web). If the app passes the value to its own action instead, that action must clear its state on sign-out.

### Native builds

A local Expo module needs a native development build. It does not need `expo-dev-client`. Build with `pnpm --filter client ios` (`expo run:ios`). Expo Go and an older app binary do not contain the module, so the picker falls back to manual entry. Rebuild after any Swift change. [Expo local modules](https://docs.expo.dev/modules/get-started/)

## Exact Swift wiring

The local package is `contact-method-picker`. `expo-module.config.json` declares `platforms: ["ios"]` and `apple.modules: ["ContactMethodPickerModule"]`. Autolinking finds `ios/ContactMethodPicker.podspec`, whose pod/Swift module name is `ContactMethodPicker`, with `ExpoModulesCore`, `Contacts`, `ContactsUI` and `UIKit`. The generated provider imports `ContactMethodPicker` and registers `ContactMethodPickerModule.self`.

The Swift class declares `Name("ContactMethodPicker")`, `AsyncFunction("pick")` and `AsyncFunction("cancel")`, both on the main queue. JavaScript uses `requireOptionalNativeModule("ContactMethodPicker")` from the host's `expo` package. Native teardown and JavaScript unmount request dismissal. Missing modules, errors, cancellation and invalid payloads allow manual entry. A pending import cannot present a picker after cancellation. [Expo autolinking](https://docs.expo.dev/modules/autolinking/), [module configuration](https://docs.expo.dev/modules/module-config/)

## Verify

From the app root:

```sh
pnpm install --no-frozen-lockfile
pnpm --filter client typecheck
pnpm --filter client test --runInBand
pnpm --filter client export:web
grep -rl "Choose a contact method" client/dist/_expo/static/js/web
```

If `pnpm install` changes `pnpm-lock.yaml`, commit it with the recipe. The app's Docker build and CI run `pnpm install --frozen-lockfile`, and they stop when `pnpm-lock.yaml` does not match the `package.json` files.

The last command prints the web chunk of the Contacts screen. The tests cover one-method payloads, extra-field removal, malformed data, missing binaries, cancellation during import and selection, repeated requests, errors, manual validation, and the screen fallback on iOS and Android. The web build uses the same manual-entry branch as Android. The tests do not compile Swift or open native dialogs. Manual validation checks syntax only. Extensions, local-number rules, normalization and deliverability stay app decisions.

Then check the native wiring from the catalog root. It needs no Mac:

```sh
bash recipes/expo-contact-picker/checks/verify.sh /path/to/app
```

The script resolves autolinking for Apple and Android, generates an iOS module provider, and generates an iOS project in `client/ios` with `expo prebuild --platform ios --no-install`. It checks that iOS includes the module, Android excludes it, `expo-contacts` is absent, and there is no contacts usage key or entitlement. It deletes `client/ios` when it ends and stops if `client/ios` already exists. It does not install CocoaPods or compile a binary. It keeps its output folder under `$TMPDIR` and prints the path. Delete that folder after the run.

## Build and accept on the Mac

Use a disposable app checkout with the recipe installed. Use synthetic contacts, including contacts with multiple phone/email values, no methods, absent names, non-Latin names and photos.

With Xcode and CocoaPods installed, run from the app root:

```sh
pnpm install --no-frozen-lockfile
pnpm --filter client typecheck
pnpm --filter client test --runInBand
pnpm --filter client ios
```

`expo run:ios` runs prebuild and `pod install`. For an app with hand-maintained native projects, review before prebuild and keep its native edits. Select an available iOS simulator when prompted. The simulator needs no signing identity. A physical iPhone needs the pilot owner's signing setup. Sign in, then open Contacts from the home header.

Mac acceptance must confirm:

- CocoaPods integrates the local pod and Xcode compiles/links the Swift class. The simulator opens the native picker, not the missing-module fallback.
- There is no broad contacts prompt on a fresh install or after contacts permission is denied. A contact opens its detail card. Tapping one phone/email returns exactly that value and the available name. No other method or native ID crosses the bridge.
- App confirmation is required before `onConfirm`. Cancellation, interactive dismissal, unavailable presentation, no-method contacts, repeated taps, unmount/reopen and background/foreground transitions remain usable. Late results do not replace manual input.
- Manual phone/email entry works on iOS, Android and the web. Selecting the current type again keeps input and error. Switching type clears them. Check large text, both themes, VoiceOver/TalkBack and keyboard reachability.
- A photo-bearing synthetic contact adds no contact image to the app container or cache. Inspect the built Info.plist and entitlements. Confirm that the recipe makes no network traffic and stores nothing. Leave the screen and sign out, then check that the value is gone.

Linux generation and the web export do not prove Swift compilation, CocoaPods integration or physical-device behavior. These checks stay pending until a Mac runs them.

## Upgrade from 0.2.0

Version 0.2.0 installed into the old `mobile/` app from `expo-shell`. That app and recipe are removed. Install 0.3.0 into the Bootstrap `client/`. Delete `mobile/src/contact-picker/`, `mobile/modules/contact-method-picker/`, `mobile/src/ContactScreen.tsx` and the Contacts route in `mobile/src/App.tsx` only after the `client/` app replaces the `mobile/` app.

## Roll back

Remove the Contacts link from `home.tsx`. Keep the anchored `client/.gitignore` lines if another local module needs them. Revert the owned files after you check for later app changes, including the Contacts screen. Remove the install record. Rebuild the native app to remove the local pod. There is no setting, server state, migration or provider state to remove. A rollback to 0.1.0 restores its legacy image-cache limitation. Do not treat that version as meeting the approved field-only contract.
