# Changelog

Notable changes to Pocket Tanks Web Edition are recorded here.

## [Unreleased]

### Added
- Playwright end-to-end coverage for weapon drafting, player controls, firing, turn handoff and volley progression.
- Cross-browser test projects for Chromium, Firefox and WebKit.
- Pixel 7 and iPhone 13 mobile viewport/device-emulation checks.
- Desktop and mobile Chromium screenshot regression references.

### Changed
- GitHub Pages deployment and tagged releases now wait for the Playwright browser suite.

## [1.1.1] - 2026-12-13

### Added
- GitHub Pages production deployment after successful tests and build on `main`.
- Tag-driven GitHub Releases with a deployable site archive and SHA-256 checksum.
- A generated `version.json` manifest in production build output.

### Changed
- Standardized release numbering on Semantic Versioning.
