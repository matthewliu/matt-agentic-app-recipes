# Native screenshot pass

Two scripts take screenshots of the 9 page recipes on an iOS simulator and an Android emulator, in light and dark mode. The scripts are harness code. No app installs them.

## Set up the worktree

1. Make sure that `tools/frontend-harness/node_modules` is a real folder. Do not use a symlink to the `node_modules` of another worktree.
2. If it is a symlink, remove the link only (`rm node_modules`, with no trailing slash). Then run `pnpm install`, or make an APFS clone of the other folder with `cp -cR <other-worktree>/tools/frontend-harness/node_modules node_modules`.
3. Assemble each theme with the 9 pages:

   ```sh
   cd tools/frontend-harness
   node scripts/assemble.mjs --theme harbor --pages home,dashboard,sign-in,settings,feed,chat,market,pricing,landing --out np-b-harbor
   ```

With a symlink, every page is blank and there is no error message. Metro puts NativeWind in the bundle two times: one copy with the link path and one copy with the real path. The styles go into one copy, and the components read the other copy. To check a bundle, count the module paths that end in `react-native-css-interop/dist/runtime/native/styles.js`. The correct count is 1.

Do not run `expo export` or `check.mjs` in the same worktree during a pass. Each Metro start empties the NativeWind cache files in `node_modules`, and an export reads those files.

## iOS

### Make the simulator and the build

Do these steps one time. The build took 6 minutes on 2026-12-22.

```sh
xcrun simctl create native-pass-a-iphone com.apple.CoreSimulator.SimDeviceType.iPhone-18-Pro com.apple.CoreSimulator.SimRuntime.iOS-27-2
node scripts/native-shoot-ios.mjs --build
```

`--build` replaces the folder `.assembled/np-a-ios-shell/` and makes one debug build in it. Every theme uses that build. If a native dependency changes, run `--build` again.

### Run one theme

```sh
node scripts/native-shoot-ios.mjs np-a-harbor --theme harbor --device native-pass-a-iphone \
  --metro-port 8201 --backend-port 4971 --out <shots-dir>
```

Harbor took 60 seconds without `--scroll`.

| Option | Use |
| --- | --- |
| `--device <name>` | The simulator name or UDID. The script starts the simulator if it is off. |
| `--shell <name>` | The folder in `.assembled/` that holds the build. The default is `np-a-ios-shell`. |
| `--pages home,chat` | Take only these pages. |
| `--scroll <n>` | Also take up to `n` lower screens of each page, in `scroll/`. The maximum is 12. |

The script writes these files to `<shots-dir>/ios/<theme>/`:

- `<page>-<light|dark>.png`: the first screen of each page.
- `chat-reply-<light|dark>.png`: the chat page with a fake reply.
- `sheet.jpg`: the first screens in one grid.
- `sheet-scroll-light.jpg` and `sheet-scroll-dark.jpg`: the lower screens, when you use `--scroll`.
- `metro.log`: the Metro output and the app messages.

The script prints a `NOTE` line for a page that did not open or did not stop moving. Examine those shots first.

To run two themes at the same time, give each run its own tree, device, Metro port, and backend port. Two runs cannot use one tree, because the script writes the backend port to `client/.env.local`.

The simulator stays on after a run. To stop it, run `xcrun simctl shutdown native-pass-a-iphone`.

### How it works

- The script sets `RCT_jsLocation` in the app's settings, so the app loads its JavaScript from the given Metro port. Port 8081 stays free.
- The script approves the app's URL scheme in the simulator. Without this approval, iOS shows an "Open in" alert for each deep link.
- The script adds the route `harness-session` to the assembled tree. The route saves the fixed demo credential in the device secure store and hides React Native's warning boxes. It also reports the open path to the fake backend.
- `simctl` has no touch input. The `harness-session` route scrolls the page and presses the chat buttons through React instead.

### Limits

- The route signs in without the system browser. This pass does not test the browser sign-in flow.
- The script does not send real touches. A press through React does not show touch problems, such as a target that is too small.
- The pass uses one phone size, iPhone 18 Pro. It does not test tablets or landscape.
- The app is a debug build. It does not show release-only problems.

## Android

### Run one theme

```sh
node scripts/native-shoot-android.mjs np-b-harbor --theme harbor --device native-pass-b \
  --metro-port 8202 --backend-port 4972 --out <shots-dir>
```

| Option | Use |
| --- | --- |
| `--emulator-port <n>` | The port for a new emulator. Use an even number. The default is 5574. |
| `--shell <name>` | The folder in `.assembled/` that holds the debug APK. The default is `np-b-shell-android`. |
| `--pages home,chat` | Take only these pages. |
| `--scroll <n>` | Also take up to `n` lower screens of each page, in `scroll/`. |

The script writes these files to `<shots-dir>/android/<theme>/`:

- `<page>-<light|dark>.png`: the first screen of each page.
- `chat-reply-<light|dark>.png`: the Chat page after the demo reply.
- `sheet.jpg`: the first screens in one grid.
- `sheet-scroll-light.jpg` and `sheet-scroll-dark.jpg`: the lower screens, when you use `--scroll`.
- `metro.log` and `device.log`: the Metro output and the app messages.
- `failure.png`: the screen at the time of an error.

The script prints a `NOTE` line for a page that did not open or did not stop moving. Examine those shots first.

One theme with `--scroll 4` took 275 to 323 seconds on 2026-12-22, while other emulators ran on the same Mac.

### Make the emulator

The Android SDK on this Mac has no `avdmanager`. Copy the settings of an AVD that exists:

1. Make the folder `~/.android/avd/<name>.avd`.
2. Copy `config.ini` from `~/.android/avd/Medium_Phone.avd` into it. Change `AvdId` and `avd.ini.displayname` to `<name>`. Set `hw.cpu.ncore=4` and `hw.ramSize=4096`.
3. Copy `~/.android/avd/Medium_Phone_API_37.0.ini` to `~/.android/avd/<name>.ini`. Change `path` and `path.rel` to the new folder.

The script starts the emulator without a window if it is not running. The emulator stays on for the next theme. To stop it, run `adb -s emulator-<port> emu kill`.

### How it works

- The first run builds one debug APK in about 3 minutes. Every theme uses that APK, because a theme changes only the JavaScript, the fonts, and the images. Metro supplies those files.
- If a native dependency changes, delete the `.assembled/<shell>` folder. The next run builds the APK again.
- The script sends the Metro and backend ports to the emulator with `adb reverse`. It sets `debug_http_host` in the app, because an emulator build uses port 8081 of the Mac by default.
- The script clears the app data before each theme. It then grants `ACCESS_LOCAL_NETWORK`, because Android 17 shows a permission dialog without it.
- The `harness-session` route signs the demo person in and out. The script takes the landing, market, pricing, and sign-in shots signed out.
- The script finds the emulator by its AVD name and sends commands to that emulator only.

### Limits

- The route signs in without the system browser. This pass does not test the browser sign-in flow.
- The pass uses one phone size: 1080 x 2400 pixels at 420 dpi (411 dp wide). It does not test tablets or landscape.
- The app is a debug build. It does not show release-only problems.
- The APK holds arm64 code only. It does not run on an x86 emulator.
