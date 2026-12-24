# Pixa Mac Build 4

Branch: `pixa-mac-intelligent-build4`. Verified baseline: `7bdfbcae16ba7664de1d5a02e53009b83f073bd2`, tagged `pixa-v0.7.1-build3`. Build 3 [verification](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/51391957151) succeeded. The original working tree was clean.

The discovery rules are isolated from network, persistence and platform UI. Native Mac presentation consumes them through the existing staged shell. Shared collection caching retains backdrop and rating fields from the existing TMDB response. No schema migration is required.

Next checkpoint: wire the daily picks, thematic rotation, category destinations and personalised Discover tabs into the Mac shell.
