# Pixa Build 7 performance and handover

| Check | Build 6 | Build 7 candidate |
| --- | --- | --- |
| Mounted poster source on ordinary scroll | Can be deleted by the estimated decoded-byte budget | Source remains assigned during ordinary scroll |
| Startup from cached discovery | Same-day Picks and previously cached catalogue pages | Cross-day Picks fallback and bounded persistence of public catalogue responses, plus local SQLite Continue Watching |
| Actual cached A7 startup time | NOT VERIFIED | NOT VERIFIED |
| A7 network and decoder counts | NOT VERIFIED | NOT VERIFIED |
| Physical actor rasterisation and RAM | Physical strip problem reported | NOT VERIFIED |
| Battery and thermal comparison | NOT VERIFIED | NOT VERIFIED |

The WebKit fixture runs 30 vertical and 20 horizontal scroll round trips against a production Home poster, tests ten synthetic nested filmography scroll round trips, reclaims off-screen artwork on simulated pressure, and tests cross-day Picks with external requests blocked. No fixture result is a device timing. The read-through metadata snapshot has a budget of 850,000 JSON characters and up to 100 public catalogue entries. It restores available request inputs for the existing Home builders. It is not a complete serialized shelf tree, and it cannot guarantee that every previous shelf or provider tile is available offline. Cloud credentials, playback records and native downloads are not part of that metadata cache.

The packaged source is on `pixa-ipad-fluidity-build7`. The background sync, player engines, native decoder policies and next-action flow carry forward. Full dynamic scroll instrumentation, iOS 12 rasterisation diagnosis, production cloud comparison and native performance traces remain follow-up work. Resume with the Build 7 branch and the linked candidate run.
