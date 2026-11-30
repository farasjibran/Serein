# Intel Mac Support

**Branch:** `feat/intel-mac-support`

**Date:** 2026-11-30

**Request:** Add native Intel Mac support alongside Apple Silicon.

## Changes

- Added native Intel jobs to CI, the release matrix and the Nix build, plus the `x86_64-darwin` flake output and macOS 26 SDK for Nix. Draft PRs can build an ad-hoc-signed Intel app as an Actions artifact without publishing a release.
- Selected Xcode 26.3 for Intel CI and release builds because the Metal bridge uses macOS 26 SDK APIs; release packaging checks the resulting binary architecture.
- Fixed `lipo` argument order in draft and release packaging. For draft artifacts only, disabled LTO, increased codegen parallelism and added a Rust build cache; production release optimization is unchanged.
- Updated Homebrew release automation to select ARM64 or X64 archives and checksums, including migration of the existing ARM-only cask.
- Documented both archive names and the remaining validation gap.
- Fixed the macOS screen picker crash by using its filter-only callback instead of the metadata callback, which queried an unavailable `includedDisplays` key on macOS 14. Screen and window size checks and cancellation remain in place; draft Intel CI runs synthetic picker regression tests.
- Upload the already-zipped Intel preview artifact directly so the downloaded ZIP extracts to `Serein.app` in one step, retaining its permissions and ad-hoc signature. Release smoke checks the direct-upload configuration.

## Verification

- Release smoke, including synthetic signing, cask migration/idempotency and workflow shell syntax: passed. The smoke used two temporary, locally created fixture tags; both were removed afterward.
- Homebrew loaded the generated cask on Intel and selected the X64 URL and checksum; Ruby syntax, Rust formatting and `git diff --check` passed.
- Native Intel `cargo check --locked -p serein --bin serein --no-default-features`: passed using an isolated Swift 6.3 toolchain and macOS 26.5 SDK. The system Command Line Tools have mismatched Swift interfaces, and do not include the macOS 26 SDK.
- `cargo xtask check` with the isolated toolchain passed formatting and Clippy, then stopped at `video_encode::macos::tests::encodes_annex_b_keyframes_when_hardware_is_present` (527 tests passed before this failure): the 2016 Intel MacBook Pro produced keyframes on all eight test frames. The cause and live video impact remain unknown.
- `cargo xtask package` exceeded two local ten-minute timeouts. On GitHub's Intel runner, the initial clean package step took 47m 24s and failed after compilation because `lipo` received its arguments in the wrong order. The corrected commands passed local real-Mach-O checks for Intel, ARM and mismatched architectures.
- The faster draft build passed on GitHub ([run 46366510281](https://github.com/farasjibran/Serein/actions/runs/46366510281)): the clean package step took 20m 57s (26m 27s faster), with no cache hit. The uploaded app was verified as x86_64 with a valid ad-hoc signature; a follow-up cache-hit package step took 9m 49s.
- The user confirmed the Intel preview app starts. Screen share previously aborted on macOS 14.8.9 with an `includedDisplays` key-value-coding exception; the filter-only fix has not yet been verified using a real picker or live call.
- Camera capture also failed in other apps and the system camera daemon reported zero delivered frames with USB packet errors; investigation is deferred while the user is clipping video. Audio and signed/notarized release remain unverified. Nix is not installed locally.
