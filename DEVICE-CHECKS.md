# Release verification still required

Run each scenario on both a physical iPhone and Android phone. Record OS version, build, actual result and delivery time. No device results have been recorded yet.

1. Install fresh, switch to airplane mode and create all four item types. Force quit while editing. Relaunch, check text, Markdown, checked items, conversion and search.
2. Complete a recurring task across a month boundary. Verify one successor, archived history, past deadlines and rescheduling. Verify the calendar and Profile counts.
3. Check in twice and change time zones across midnight. Verify stable local dates, weekly thresholds, missed periods, backfill and protected periods.
4. Deny notification permission, then grant it. Test quiet hours, category switches, editing, completion, reboot, offline delivery, time zone changes and cancellation on logout. Check Android channel behavior and iOS pending capacity.
5. Run the Release API against disposable PostgreSQL with TLS. Migrate twice and verify the second run is a no-op. Register, reset via SMTP, and confirm the previous token is rejected.
6. Use two devices on one account. Disconnect both, edit the same item, reconnect, resolve both ways and repeat with a deletion. Interrupt upload after server commit and verify retry. Check that a second account never sees the first account's records.
7. Test large libraries, text scaling, VoiceOver, TalkBack, contrast, animation settings, keyboard avoidance and share-sheet export. Review backup and notification privacy before shipping.


## Additional redesign gates

- Test both guest and signed-in cold starts. Interrupt every profile step and verify the correct owner resumes. Complete setup, change themes, restart, sign out, restart again, then sign back in.
- Test verification delivery, invalid and expired codes, provider cancellation, valid and invalid provider audiences, password recovery, recent-login deletion and an account switch with outstanding reminders. Check Apple provider revocation requirements before App Store submission.
- Schedule an important task with two warnings, deadline, follow-ups and chime. Test after backgrounding, reboot and travel. Exercise each action from locked and unlocked states. Confirm snoozing suppresses intermediate warnings and edits invalidate old actions.
- Check focus pause and restart. Save a backup, restore into a clean installation and test a conflicting ID. Confirm widget counts stay hidden until enabled and clear after logout.
- Check screen readers, text scaling, local dates near midnight, photo permission errors, account-specific alerts, font contrast and low-storage failure behavior. Verify app signing and install over a backup of the previous build.
