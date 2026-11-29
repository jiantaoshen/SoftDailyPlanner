# SoftDailyPlanner

SoftDailyPlanner fits flexible tasks around the fixed activities in your day. Give a task a deadline and an estimated duration, set your working hours, and open **Today** to see where it fits. If you miss a task, it stays eligible for a future plan until its deadline passes. After that, you can still review it.

Use the Android app offline as a guest, try the public demo in a browser, or sign in with an existing account to sync activities through Supabase.

## Planning your day

- **Today and Calendar.** Use Today to see current and upcoming activities or mark an earlier activity complete. Calendar opens the same editor for a selected date. The editor keeps multiline notes and uses the first line as the activity title in lists, reminders and the widget.
- **Fixed activities.** Set a start and end, choose an all-day activity, or add a repeat rule. Timed activities reserve their preparation buffer. All-day activities leave the working window available. For a repeating activity, you can mark one occurrence complete.
- **Flexible tasks.** The planner considers the earliest deadlines first and fits each task and its buffer into an available slot. Once today's plan exists, a newly added task can enter it if it is due today. Passing time alone does not reshuffle the plan.
- **Settings and reminders.** The default work window is 09:00–18:00. New activities have a 15-minute buffer, adjustable from 0 to 1,440 minutes. Android can notify you at the start of the buffer, at a chosen time for an all-day activity, or at the end of the workday. The work-end reminder defaults to off. **Save planning settings** stores your choices on the device and refreshes Android reminders and the widget.

Android stores activities in SQLite. Signed-in accounts can sync their activity records. Planning settings and generated daily plans stay on the device.

## Android home-screen widget

Add the SoftDailyPlanner widget from the Android home-screen widget picker. Open the app and let **Today** load once. The app writes the agenda that the widget displays, including preparation time and current or upcoming activities. Past time blocks remain available in the app.

| Widget message | What it means |
| --- | --- |
| Open SoftDailyPlanner to refresh | The widget needs a usable agenda for the current date and time zone. Open the app, wait for Today to load, then return to the home screen. |
| No remaining activities today | The agenda is ready and there are no more activities to display today. |

Android may delay background refreshes. A new day's flexible plan becomes available after the first successful planning refresh for that day.

## Set up the project

Run the commands below in PowerShell. The **project root** is the directory containing `package.json`, `app.json`, `android/` and `src/`. Install Node.js 22.13 or later and npm. For Android builds, configure a JDK with `keytool` and an Android SDK accessible through `ANDROID_HOME` or `android/local.properties`. Use the project's Gradle wrapper.

From the project root, install the locked dependencies on the first checkout:

```powershell
npm ci
```

For account access, copy `.env.example` to `.env` on a fresh checkout. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for your Supabase project. Use the publishable client key. Android guest mode and the browser demo work without cloud credentials.

## Build a standalone APK for a test phone

This builds **SoftDailyPlanner 1.0** (`com.softdailyplanner.personal`, Android version code `1`, Expo version `1.0.0`). Gradle's `assembleRelease` task embeds the JavaScript and assets so the installed app starts with the computer disconnected. The steps below sign that build with a local **test key**.

**1. Create the test keystore once.** From the project root, open a fresh PowerShell window and run:

```powershell
cd android
if (-not (Test-Path -LiteralPath ".\app\debug.keystore")) {
    keytool -genkeypair -keystore ".\app\debug.keystore" -storetype PKCS12 -alias androiddebugkey -storepass android -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
}
```

Keep this file for subsequent installs on the same test phone. The standard debug password `android` is for local testing.

**2. Build with the test key.** Run these commands from `android/` in the same window. The four variables supply the signing details expected by `app/build.gradle`.

```powershell
$env:SOFTDAILYPLANNER_RELEASE_STORE_FILE = (Resolve-Path ".\app\debug.keystore").Path
$env:SOFTDAILYPLANNER_RELEASE_STORE_PASSWORD = "android"
$env:SOFTDAILYPLANNER_RELEASE_KEY_ALIAS = "androiddebugkey"
$env:SOFTDAILYPLANNER_RELEASE_KEY_PASSWORD = "android"

.\gradlew.bat :app:assembleRelease
```

**3. Install the APK.** After `BUILD SUCCESSFUL`, copy `android/app/build/outputs/apk/release/app-release.apk` to the phone and open it. Alternatively, with USB debugging enabled and the computer authorized, run this from `android/`:

```powershell
adb install -r ".\app\build\outputs\apk\release\app-release.apk"
```

Open SoftDailyPlanner from the phone's app icon. To test another change, rebuild and install again with the same key. A new PowerShell window needs the four variables from step 2 again.

### Developer build with live reload

For editing with Metro, connect a device or start an emulator and run `npm run android` from the project root. The debug build loads JavaScript from the development server. To reconnect an installed development build, run `npx expo start --dev-client` from the project root.

### Sign a public release

Use a private release keystore for the APK you distribute. Open a **fresh PowerShell window** for publishing so the test signing variables are cleared. Set the same four `SOFTDAILYPLANNER_RELEASE_*` variables to your release keystore's absolute path, store password, key alias and key password. From `android/`, run `.\gradlew.bat :app:assembleRelease`. Keep the keystore and credentials in private storage and back them up. Future updates need the same signing identity.

Android checks the signing identity when updating an installed app. A phone with the test-signed build may require uninstalling it before installing the public build. Uninstalling removes that installation's local data, including unsynced activities.

## Run the web app

From the project root, run `npm run web` and open [localhost:19006](http://localhost:19006). The landing page is at `/`, the browser-only demo at `/demo`, sign-in for existing accounts at `/login`, and the signed-in workspace at `/app`.

To export and preview the production site:

```powershell
npm run build:web
npx expo serve
```

After publishing a signed APK to GitHub Releases, set `EXPO_PUBLIC_GITHUB_REPOSITORY` to the actual `owner/repo`. For a direct download, set `EXPO_PUBLIC_GITHUB_APK_ASSET` to the exact uploaded filename. Leaving the asset name empty opens the latest release page. Rebuild the web app to apply these settings.

## Checks and source

Run `npm test` for the regression suite and `npm run typecheck` for TypeScript checks, both from the project root. After editing native widget templates in `widget-native/`, run `npm run widget:apply-native` before rebuilding the APK.

| Path | Contents |
| --- | --- |
| `App.tsx` | App startup, session restoration and navigation |
| `src/features/activities/`, `src/features/calendar/`, `src/features/todos/` | Activity editor, calendar and Today view |
| `src/features/planning/` | Daily planning algorithm, settings and device-local plan storage |
| `src/features/sync/` | Android SQLite storage, guest data and account synchronization |
| `src/features/reminders/` and `src/features/widget/` | Notifications and the agenda sent to the Android widget |
| `src/features/web/` | Landing page, public demo, sign-in routing and account workspace |
| `src/shared/` | Data models, date utilities, API access and shared UI |
| `android/` | Gradle project, Android manifest and native widget implementation |