# Pixa Build 7 data recovery and rollback

Build 7 recovers visibility of episodes already stored as dated events or explicit completions. This is a derived view, so repeated runs do not insert viewing events or infer earlier episodes. Explicit unwatched state overrides historical completion for watched presentation. Missing dates stay unknown. Unmatched identifiers remain in the underlying data.

Export a Pixa backup before requesting cloud reconciliation. Settings → Build 7 Diagnostics → Reconcile Available Cloud History replays accessible cloud revisions from zero through the existing paginated merge and sync. It can upload merged records as normal sync does. Settings → Cloud Synchronisation displays the outcome. The diagnostics export is an aggregate, selectable report and omits tokens, service URLs, user IDs and title identities. It cannot confirm the existence of a particular episode on another device.

If the Mac has the only surviving records, retain a copy of its existing backup and first try the Mac's normal Sync Now workflow against the intended account. Verify the result before any import, then reconcile on the iPad. Use isolated copies before any manual merge. No live history was repaired during development.

Build 6 rollback tag is `pixa-ipad-v0.7.1-build6-fluidity` at `04d3b74dd255865ffb88754e589a3e19abfe5002`. [Build 6 IPA](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/52062281727/artifacts/17956258737). Upgrade in place with the previous Sideloadly identity and bundle ID. Keep the backup before any rollback or installer change.
