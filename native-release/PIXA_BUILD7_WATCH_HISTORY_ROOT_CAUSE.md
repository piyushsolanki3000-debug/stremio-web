# Pixa Build 7 watch-history root cause

| Data source | Total records | Watched movies | Watched episodes | Oldest record | Latest record |
| --- | --- | --- | --- | --- | --- |
| MacBook local database | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED |
| Supabase cloud | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED |
| iPad local database | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED |
| iPad Watch History UI dataset | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED |
| Trakt/Stremio imported history | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED |

| Episode | MacBook | Cloud | iPad | Watch History | Watched and full progress | Mapping / loss point |
| --- | --- | --- | --- | --- | --- | --- |
| The Good Doctor S7 E7 | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED |
| The Good Doctor S7 E8 | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED |
| The Good Doctor S7 E9 | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED |
| The Good Doctor S7 E10 | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED |
| The Big Bang Theory historical episodes | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED | NOT VERIFIED |

Source review confirmed that Settings history required a legacy count/bitmap to admit a title and required that bitmap and metadata to present individual episodes. Explicit episode states and timestamped events could therefore exist while remaining hidden. Build 7 admits explicit history and presents local episodes before trying optional title metadata. Canonicalisation uses exact IMDb and verified TMDB series mapping, retaining dates and explicit unwatched overrides. The iPad parser also stops trimming the incoming event list to the newest 1,000 array entries. Other clients can still have their own retention limits.

The checked-in Supabase schema stores one row per owner, profile and title. Distinct episode IDs and events live inside the row payload. The MAC and iPad builds share the union of dated events and per-episode state maps in the synchronisation code. Revision pulls request 100 rows per page, merge into local records, use a compare-and-swap write, and persist the cursor after the sync chain. This confirms the repository design only. It does not confirm deployed policies, successful Mac uploads, exact stored episode aliases, or how many episodes can be recovered.

No access to the user's local devices, live Supabase account, credentials, or import archives was available. Actual recoverable counts and whether any record was lost before it reached the iPad are unknown. Use the aggregate diagnostic export and an authorised read-only comparison of backed-up Mac/iPad/Supabase records for attribution. Do not share access tokens or paste raw exports into public issue trackers.
