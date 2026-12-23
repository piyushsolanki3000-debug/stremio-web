# macOS Interface Refinement Edition

Base: c5353fd4f9624dd0d919c71a7d6c3911c0582a90, preserved by pixa-v0.7.1-build1.

Build 1 mixed dashboard rows with a second provider directory, legacy catalogue controls, and separate Library browse state. Provider links went through the embedded Discover hub. Personal rows mutated into grids in place. The Mac-only presentation adapter replaces these entry points while continuing to use existing record, artwork, preference, and metadata interfaces.

## Search investigation

The older Discover topic search uses the queued TMDB client. Dedicated title search uses a separate cancellable XHR. Its request setup and send were unguarded, so a synchronous failure after setting “Searching…” bypassed completion. The path also had no visible retry and reduced network, authentication and response errors to one message. Build 2 guards each terminal path, adds a deadline independent of the XHR timeout, retains cancellation and opens the same title search from Discover. The failure path is reproducible in a fixture. The owner’s original device failure has no captured network trace.
