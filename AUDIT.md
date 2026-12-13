# StreakNote · audit before redesign

## 1. Current architecture
Expo SDK 54, Router tabs and a shared Screen component render a Zustand projection of SQLite JSON records. Every save rewrites a document in a transaction, then rereads all local records. Owner and ID form the key. Dirty rows are the upload queue. The client downloads a snapshot, blocks divergent writes for review, then uploads by version. SecureStore persists a bearer session. ASP.NET Core Identity uses a custom EF user store and PostgreSQL in Release. Integration uses SQLite. Android native sources are generated. The pre-existing APK predates this work.

## 2. Existing features
Home, Tasks, Notes, Calendar and Profile tabs, floating creation modal, Markdown source with preview, inline checklists, linked tasks, filters, tags, folders, recurring tasks, manual habit protection and retrospective check-ins, rolling insights, date notifications, settings, text export and optional account sync. Registration, login, SMTP reset and logout are present. Baseline Node domain and HTTP integration suites pass.

## 3. Missing features and risks
No launch gate, provider login, verification, account deletion, guided setup, avatar, universal search, focus timer, import or widgets. Guest data renders before SecureStore resolves. A single document carries preferences. Every keystroke can trigger a full reload. Notification IDs omit the account, pending alerts lack actions and reconciliation depends on Home. The calendar can show today's habits on stale dates. A recurring successor can be overwritten on replay. Current tests do not prove native behavior. The SDK folder is inaccessible in this session.

## 4. Storage changes
Keep the existing records, queue and conflicts. Extend the settings document compatibly. Keep navigation flags, focus deadlines, snoozes and device permissions local. Preserve original event IDs and historical tasks. Add verification and provider subject fields via an additive PostgreSQL migration. Do not merge different account identities by email alone.

## 5. Delivery sequence
1. Session gate, onboarding, account lifecycle and provider validation.
2. Five tabs, personal dashboard and profile, quick capture and search.
3. Offline reminder actions, quiet hours, habit deadlines and recurrence safety.
4. Focus, backup, privacy and widget integration.
5. Regression suites, platform bundles and device verification where available.

Use saved records only. Keep guest mode and the original APK. Never infer delivery or device success from a compiled bundle.

### Phase 1
Verification precedes account creation. Legacy password accounts retain access. Deletion requires a fresh session. SMTP pickup integration passed. The setup cursor stays in device SQLite and the profile syncs with settings. Provider accounts are keyed by validated issuer and subject.

### Phases 2–3
Five visible tabs and a hidden Profile route. Minute updates use local time. Reminder IDs include ownership and edit version. Actions bring the app forward. Snooze state is device-only. The notification planner regression suite covers quiet hours, early offsets, follow-ups and snooze invalidation.

### Phase 4
Restart tests verify focus countdown, setup progress and duplicate backup rejection. Restore merges missing IDs in a transaction and preserves tombstones. The share and file dialogs require device checks.

### Phase 5
Android prebuild generated the custom widget receiver, Kotlin package and chime. Gradle configuration ran with the cached distribution, but SDK discovery failed. Native device delivery, widget rendering and Google and Apple authentication have not been validated. No new APK was produced. Local API tests use EF SQLite, not the production PostgreSQL provider. Review DEVICE-CHECKS.md before release.
