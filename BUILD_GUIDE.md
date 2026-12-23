# BUILD_GUIDE.md

## 1. Prerequisites

### Automated unit tests (Linux, macOS, or CI)
- Node.js `>= 22`
- Python `3.12+`
- Git

### Browser & SQL fixture tests (CI / Linux / macOS)
- `playwright-core@1.55.0` (WebKit)
- `@electric-sql/pglite@0.3.14`
- C compiler (`cc`) with ASan/UBSan for playback clock and battery policy tests

### Native ARM64 packaging (macOS or GitHub Actions only)
- macOS runner with Xcode command-line tools and iOS/macOS SDKs (`macos-26-intel` is used in CI)
- `Vendor/MobileVLCKit/fetch-vlckit.py` downloads MobileVLCKit 3.7.4 (cached under `.cache/vlckit` in CI)
- **Note**: Antigravity's remote execution environment is Linux `x86_64` and does **not** have Xcode or Apple SDKs. Use GitHub Actions for IPA/DMG builds or run them locally on the MacBook Air M1.

## 2. Running Shared Unit Tests Locally

From the repository root (on branch `antigravity/v0.7.1-build2` or `pixa-native-v0.7.1`):

```bash
node native-release/sync-test.cjs
node native-release/discovery-test.cjs
node native-release/search-test.cjs
```

## 3. Staging a Platform Worktree (Same as CI)

To inspect the exact staged source that CI compiles for `ipad`, `iphone`, or `mac`:

```bash
python3 native-release/stage.py ipad /tmp/pixa-stage-ipad
python3 native-release/stage.py iphone /tmp/pixa-stage-iphone
python3 native-release/stage.py mac /tmp/pixa-stage-mac
```

With Playwright + PGlite installed (e.g. `NODE_PATH=/path/to/fixtures/node_modules`):

```bash
cd /tmp/pixa-stage-ipad
export PW_ENGINE=webkit PI_CAPTURE_DIR=/tmp/pixa-fixtures
mkdir -p fixture/src "$PI_CAPTURE_DIR"
python3 native/bundle-lite.py fixture/Lite/index.html
python3 pi/adapt.py fixture fixture/src/main.m
python3 pi-phone/adapt.py migration fixture fixture/src
python3 pixa-finish.py ipad fixture fixture fixture/src
node pi/smoke.cjs fixture/Lite/index.html
node /path/to/repo/native-release/discovery-smoke.cjs fixture/Lite/index.html
node pi/sync-sql.cjs
```

Replace the adapt/smoke commands for `iphone` (`pi-phone/adapt.py phone`, `pi-phone/smoke.cjs`) and `mac` (`macos/bundle.py`, `pi/adapt.py --shell-only`, `macos/adapt.py`, `pi-macos/adapt.py`, `pi-macos/smoke.cjs`).

## 4. Packaging via GitHub Actions

Primary unified native workflow: [`.github/workflows/pixa-native.yml`](.github/workflows/pixa-native.yml).

- Triggers on push to `pixa-native-v0.7.1` or `antigravity/v0.7.1-build2` (paths: `native-release/**`, `pi/**`, `.github/workflows/pixa-native.yml`), or manual `workflow_dispatch` with `target_platform` (`mac`, `ipad`, `iphone`, `all`; default `mac`).
- On `antigravity/v0.7.1-build2`, `baseline-fixtures` runs for all 3 platforms (`ipad`, `iphone`, `mac`) to guard against shared overlay regressions, while `package` builds **only `mac`** as the Build 2 pilot.
- Output artifact (with SHA-256 verification via `shasum -a 256 -c Pixa-*.sha256`):
  - `Pixa-v0.7.1-Build2-mac-ARM64` (`Pixa-0.7.1-Build2-macOS-arm64.dmg` + `.sha256`)

## 5. Building Pixa Web Preview

On branch `pixa-web-preview` (separate from native branch):

```bash
python3 pixa/build.py /absolute/path/to/dist
```

CI workflow: `.github/workflows/pixa-web-preview.yml` (on `pixa-web-preview` branch). Output is a static HTTPS/localhost site; do **not** auto-deploy to production.

## 6. Safe Upgrade & Sideloading Notes

1. Always export a **personal data backup** and (where available) an **encrypted device configuration backup** before upgrading.
2. **Do not uninstall** the existing app before upgrading; install over it using the same Sideloadly account and bundle ID override (`com.stremiolite.pi` for iPad, `com.stremiolite.pi.iphone` for iPhone).
3. On macOS, close the running app, mount the ad-hoc-signed DMG, and replace `/Applications/Pixa.app`. If blocked by Gatekeeper, approve via **System Settings → Privacy & Security**.
4. Keep the previous IPA/DMG and backup files for rollback. Lower-version downgrades may be rejected by iOS/Sideloadly.
5. Verify `CFBundleIdentifier`, `CFBundleShortVersionString`, `CFBundleVersion`, and `MinimumOSVersion`/`LSMinimumSystemVersion` inside built artifacts before distributing.

## 7. Recovery Commands

```bash
# Path A: Resume Antigravity development
git checkout antigravity/v0.7.1-build2

# Path B: Recover exact pre-Antigravity Codex source state
git checkout pixa-pre-antigravity-20261223
# (points to c5353fd4f9624dd0d919c71a7d6c3911c0582a90, identical to pixa-v0.7.1-build1)
```
