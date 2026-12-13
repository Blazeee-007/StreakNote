# StreakNote

Never lose track of what matters.

This is a development build of an offline-first Expo application and ASP.NET Core API. Read AUDIT.md for the baseline and DEVICE-CHECKS.md for remaining release gates. Native compilation, device behavior, SMTP, external provider sign-in and PostgreSQL integration remain unverified.

## Run the mobile client

Use Node 22.13 or newer, npm, and Android Studio or Xcode on macOS. Run these commands from the repository root.

    cd mobile
    npm ci
    npx expo install --check
    npm run check
    npx expo run:android

For iOS use `npx expo run:ios` on macOS. Use a native build for reminder testing. Use the included lockfile to reproduce the tested versions. The initial installation needs registry access. Once built, guest mode uses no API. Choose Quick Add to create an item. Text edits autosave. Apply dates and times with Save schedule. Dates use YYYY-MM-DD and times use local 24-hour HH:mm. Checklists use Markdown lines beginning with `- [ ] `. Tap a note's Preview button for rendered markup.

For cloud access set EXPO_PUBLIC_API_URL in mobile/.env.local to the HTTPS API origin without a trailing slash or /v1. Restart Metro after changing it. Never put secrets in Expo public variables. On first launch choose Join Now or Login. From offline mode use the dashboard avatar to open Profile. Without a configured API origin the app presents local mode. Guest data stays separate. Import copies guest records with new-to-account IDs, excluding preferences. Logout clears credentials and switches back to guest. Pending account records stay on this device. Sign back in to resume after the 12-hour token expires.

## API installation and deployment

Use a .NET SDK capable of targeting net8.0 and the .NET 8 ASP.NET runtime. Check support and update pinned dependencies before exposure. Provision a private PostgreSQL database and a dedicated role. Supply the following process environment variables through a secret manager.

| Variable | Meaning |
| --- | --- |
| DATABASE | Npgsql connection string with verified TLS for remote databases |
| JWT_KEY | Base64 encoding of at least 32 cryptographically random bytes, shared across replicas |
| SMTP_HOST, SMTP_FROM, SMTP_USER, SMTP_PASSWORD | Reset email service with STARTTLS on port 587 |

From the root run

    dotnet publish api -c Release -o .build/publish
    dotnet .build/publish/StreakNote.dll --schema
    dotnet .build/publish/StreakNote.dll --migrate
    dotnet .build/publish/StreakNote.dll

Review api/schema.sql before applying the initial migration. Run migrations once using a schema owner, then run the service with a restricted data role. Do not apply both the script and the migration manually. Persist and protect ASP.NET Data Protection keys across restarts and replicas for recovery codes. Place the service behind an HTTPS gateway. Restrict direct access to the app port, configure trusted proxies and rate limits, suppress body logging and monitor /health. Health checks process availability only. Back up PostgreSQL and test restores. Do not deploy the Integration configuration.

POST /v1/auth/register sends a verification code. POST /v1/auth/verify accepts email, password and code, and creates the account. Login, recover and reset remain under /v1/auth. Send the returned token as Bearer authorization. GET /v1/sync returns a full account snapshot. GET /v1/{kind} and GET /v1/{kind}/{id} read records. PUT /v1/{kind}/{id} accepts id, version and data, a serialized JSON Item. Use version 0 for creation and deleted=true inside data for deletion. Stale writes return HTTP 409. Kinds are notes, tasks, checklists, habits, events and settings.

## Architecture and tradeoffs

- mobile/src/core.ts contains the SQLite schema and domain rules. The composite owner and ID key isolates guest and account data. Each JSON document has timestamps, a server version and a dirty flag serving as the durable outbox. Multi-record operations use SQLite transactions. Zustand is a view of SQLite. TanStack Query handles account requests.
- Sync pulls first, checks versions, then uploads pending changes. Identical retries are idempotent. Acknowledgements clear the flag only when the sent bytes still match. Concurrent changes stay in the conflicts table until a Profile choice. Dirty records retry on foreground, reconnect, edits and a minute timer while running. Tombstones persist. Local saves update only affected rows in memory. Full server snapshots and synchronous local reloads after remote changes still need profiling for large libraries. The server limits each document to 500,000 characters.
- Daily check-ins use local civil date keys, retaining their original day after travel. Weekly targets count distinct dates over seven days anchored on the start date. Open periods do not break a streak. A partial final period keeps the full target. Protection skips a missed period without increasing the streak. Calendar supports retrospective check-ins. Misses, streaks and charts derive from persisted history. Changing a habit schedule reinterprets earlier events. Analytics use rolling windows. Missed tasks count past dates left unfinished, completed late or moved after the original day.
- Local reminders reconcile on changes and foreground, with a 14-day habit and summary horizon and at most 60 pending alerts. Quiet hours defer alerts or skip those that would spill past the day. Weekly alerts prompt a review. Future summaries reflect the last scheduling pass. At-risk alerts target daily or weekly period boundaries when a streak is active. No background polling is required. Reopen after travel, reboot or long inactivity. OS delivery and exact timing are not guaranteed.
- SQLite is app-private and unencrypted at the application level. SecureStore holds the session. Reminder previews can contain titles. Profile export and Save backup use readable JSON excluding credentials and deleted records. Restore accepts backups up to 25 MB. It inserts missing IDs atomically and skips existing IDs, including tombstones. Restore to a signed-in account queues imported rows for sync. Protect exported files.

## Verification

Run from the root with Node 22.13+ and .NET installed.

    node --experimental-strip-types tests/test.mjs
    node --experimental-strip-types tests/extras.mjs
    dotnet build api -c Integration
    node tests/api.mjs
    dotnet build api -c Release

The integration suite starts the actual API on loopback port 51872 with a transient SQLite EF provider, tests authentication and synchronization, then stops it. PostgreSQL is used in Release and Debug. tests/parse.cjs is an optional syntax check requiring @babel/parser or BABEL_PARSER pointing at its directory. It does not type-check Expo.

Before signing releases, run the scenarios in DEVICE-CHECKS.md. Use app identifiers you control, configure iOS signing and Android upload keys outside source control, build an Xcode archive and Android release bundle, and verify signed builds on physical devices before distribution.


## Standalone Android test APK on Windows

Install Android SDK Platform 36 and Build-Tools 36.0.0 through Android Studio SDK Manager. Set ANDROID_HOME if the SDK lives outside the default location. Use Node 22 and JDK 17 or the Android Studio bundled JDK. Double-click Build-APK.cmd with internet access for the initial Gradle downloads. The launcher uses the Expo release variant with the development signing key, checks the APK with apksigner and copies it to StreakNote-1.1.0-test.apk next to the launcher. Do not use this signing key for distribution. Set EXPO_PUBLIC_API_URL before building to enable optional cloud features.

## Redesign configuration

Run npm ci in mobile, then regenerate native projects after changing Expo plugins. Use npx expo prebuild --platform android --no-install on Windows and the corresponding ios command on macOS. Existing installs should retain the app identifier, SQLite file and original signing credentials. Back up before upgrading. The pre-redesign APK does not include these changes.

- Point EXPO_PUBLIC_API_URL at the deployed HTTPS API. Set SMTP variables for email verification and reset. The integration build writes test codes to a temporary file and must never be deployed. Use the migration command before enabling new clients. Legacy password logins remain usable. A verified sign-up code expires after 20 minutes. Existing open sessions expire after 12 hours. Sign in again to renew cloud access. Logout forgets the bearer on this device and keeps cached account data for offline resumption. Delete account requires a login within ten minutes.
- For Google, configure an Android OAuth client matching app.streaknote.mobile and the actual signing certificate. Set EXPO_PUBLIC_GOOGLE_CLIENT_ID and server GOOGLE_CLIENT_ID to the same web client ID. For iOS set EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID and EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME to the iOS client ID and reversed scheme. Set APPLE_CLIENT_ID on the server to the signed iOS bundle identifier and enable the Apple sign-in capability. Test real ID tokens on signed native builds. POST /v1/auth/provider/google and /apple accept a token. Provider identities stay separate from existing email accounts. No automatic linking.
- A device-only SQLite table records setup step, guest decision, focus countdown and notification snoozes. Personal profile fields, photo and reminder preferences share the synced settings record. Use Edit profile to revisit setup. Home timezone is descriptive. Schedules, current date and greetings use device local time.
- To use alarm-style reminders, grant OS permission, turn on reminders under Profile and save an alert sequence on the task. Early minutes accept a comma-separated list. Use 0 to suppress early warnings. Follow-up range is 1 to 4. Tapping the notification opens the item. Complete, Snooze and Reschedule bring the app forward. Reschedule opens the schedule editor. Alerts are local notifications subject to OS limits. No critical-alert or exact-alarm privileges are requested. Android channel and vibration changes are subject to the user's system settings. The bundled Chime is an optional custom sound. There is no arbitrary audio import.
- Android users can add StreakNote Today from their launcher, then opt into sharing counts from Profile. The widget updates from the dashboard and clears on logout. Native iOS widgets are outside this build. Focus is a local countdown with pause and resume. It does not request background execution.
- Notes have Markdown source, selection formatting and rendered preview. Full inline WYSIWYG editing is not implemented. Schedule changes reinterpret historical habit periods. Backup files exclude device-only timers and snoozes. Profile pictures are stored as size-limited JPEG data.
