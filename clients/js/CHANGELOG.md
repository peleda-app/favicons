# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.1] - 2026-12-27

### Changed

- The description, the keywords and the README say what the package is for.

### Fixed

- The example for a CDN loads version 1 instead of 0.

## [1.0.0] - 2026-12-26

### Added

- `circle` and `square` plates.
- `offset` and `monoOffset` in the palette: how far to move an icon so that it looks centred.
- `badgeStyles(palette, { size, theme, style })`: the padding, colours and offset for a badge of your own.
- `sanitizeSvg(svg)` rebuilds an SVG from the few elements and attributes an icon of the server consists of, without a DOM.

### Security

- `getIcon` passes every SVG through `sanitizeSvg`, so a server that was broken into cannot put scripts, styles, links or outside images into your page. `filtered` tells whether anything was removed. An answer that is not a readable SVG throws a `FaviconsError`.
- Palette colours that are not `#rrggbb` are ignored, so a header cannot add other CSS to your styles.

## [0.1.1] - 2026-11-22

### Added

- Private requests that read the cache only.

## [0.1.0] - 2026-11-22

### Added

- Icon addresses, the SVG with its palette and catalogs, React and Vue components, a Svelte action and a web component.

[Unreleased]: https://github.com/peleda-app/favicons/compare/js-v1.0.1...HEAD
[1.0.1]: https://www.npmjs.com/package/favicons.page/v/1.0.1
[1.0.0]: https://www.npmjs.com/package/favicons.page/v/1.0.0
[0.1.1]: https://www.npmjs.com/package/favicons.page/v/0.1.1
[0.1.0]: https://www.npmjs.com/package/favicons.page/v/0.1.0
