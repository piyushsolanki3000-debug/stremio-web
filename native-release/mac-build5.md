# Pixa v0.7.1 Build 5 — Mac visual refinement

Build 5 starts from Build 4 commit `fce2c0c77bb185f51e42a999b230e87814e56f14`, preserved as `pixa-v0.7.1-build4`. Build 4 passed CI run [51496503668](https://github.com/piyushsolanki3000-debug/stremio-web/actions/runs/51496503668).

- Ordinary titles again use the original Mac `piCard` portrait artwork, spacing and click-through to title details. Home starts with Continue Watching and Picks of the Day. The featured banner and hover actions are removed.
- Genre and decade destinations keep their existing query filters and dynamic artwork. Category colours are stable per category, with a solid fallback if artwork fails.
- Home and the two personalised Discover tabs display smaller rotating portions of the current registry. Discover Categories still exposes the full registry. Seasonal shelves share the Home thematic rotation slot.
- The existing Mac packaging workflow produces the ARM64 DMG. The bundle identifier, playback pipeline and schema are unchanged. This release does not build other platforms.

The screenshot fixtures render the staged application shell with synthetic catalogue responses at a representative Mac window size. Physical Mac acceptance remains pending.
