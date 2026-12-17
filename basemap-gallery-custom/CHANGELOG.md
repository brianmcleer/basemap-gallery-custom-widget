# Changelog

## 1.24.0 (2026-12-17)

- Added: top and bottom compare divider. Two buttons in the compare bar (swipe mode) switch the divider between left and right and top and bottom while comparing; the divider is rebuilt in the new direction with the same layers and position. A new **Compare divider** setting under Appearance picks which one compare starts with (default left and right), and XML export and import carry it as `<compareDirection>`. Side badges, the prompt, tooltips, screen reader labels and announcements say Top and Bottom in that mode.
- Help: one new compare line about the divider buttons.
- Translations: 15 new runtime strings and 4 new settings strings. Run `exb-i18n sync` before publishing.
- Tests: 77 pass (3 new: top and bottom with live switching, the default stays left and right, settings select with XML round trip).

## 1.23.6 (2026-12-04)

- Changed: Experience Builder 1.22 (Maps SDK 5.2). `exbVersion` is 1.22.0.
- Changed: the compare `<arcgis-swipe>` now follows the map component pattern Esri documents for Experience Builder 1.21 and newer: it is added as a child of the `<arcgis-map>` element (`jimuMapView.mapComponent`) with `referenceElement` set to it. Assigning `swipe.view` and adding the swipe to `view.ui` is "no longer recommended", and Maps SDK 6.0 (Q1 2027) removes the UI parts of `MapView`. The old path stays as a fallback when the host has no `mapComponent`.
- Fixed: closing compare set the deprecated `leadingLayers` and `trailingLayers` on SDK 5.x. Only `startLayers` and `endLayers` are cleared now; the deprecated names are used only on an SDK without the new ones.
- Tests: 74 pass (1 new: swipe attached to the map component).

## 1.23.5 (2026-11-17)

- Fixed: at app load the web map's own basemap drew briefly before the gallery's default replaced it. The startup extension now starts loading the default basemap as soon as the app config loads, before the map exists, reacts to the new map view through the app store instead of waiting for the next poll, and sets the basemap once the web map has loaded instead of waiting for the view to finish drawing. If the default is still loading at that point, the web map's basemap layers are hidden until it is ready, and shown again if it fails.
- Tests: 73 pass (3 new: preload and apply without waiting for the view, hidden layers restored on failure, a web map still loading).

## 1.23.4 (2026-11-17)

- Fixed: with a gallery on more than one screen size (an app with separate Large, Medium and Small layouts has a separate gallery widget, and a separate default, on each), the startup extension applied the wrong copy's default, so the desktop map came up on the tablet gallery's default. Jimu runs only the first registered APP_CONFIG_PROCESSOR, not one per widget, so only one copy's extension ever ran. That one instance now handles every copy of the gallery in the app: per map widget it picks the copy on the layout for the current screen size (falling back to the main size mode), applies that copy's default, and records it under that copy's id, which is the one the user opens.
- Fixed: a startup apply that fails is retried once after 3 seconds (a secured service can answer before sign-in has finished) before it is left to the widget. Failures are listed in `window.__bgcAppliedDefaultErrors` for the console.
- Tests: 70 pass (4 new: copy chosen by screen size, a copy per map widget, the size-mode lookup, a failed load that succeeds on the retry).

## 1.23.3 (2026-11-17)

- Fixed: the default basemap was not applied when the app loaded if the gallery sat in a Widget Controller or a closed sidebar; it only appeared when the widget was opened. Experience Builder does not render a widget until it is opened, and the default lived in the widget's own load code. A new APP_CONFIG_PROCESSOR extension (`src/extensions/apply-default.ts`, registered in `manifest.json`) runs at app load for every widget in the app, opened or not. It waits for the configured map widget's views and applies the default once per view, or the basemap Map Switcher carried in when it is in the gallery. It loads esri modules with `loadArcGISJSAPIModules` and never throws into startup.
- Fixed: closing and reopening the gallery in a controller re-applied the default and overrode the basemap the user had picked since, because a remounted widget starts with an empty record. The extension and the widget now share a `window` registry (`src/runtime/startupState.ts`) of which default was applied to which map view, so neither applies it twice.
- Internal: the basemap building logic moved to `src/runtime/basemapBuild.ts` (esri classes passed in), shared by the widget (through `basemapFactory.ts`, static imports) and the extension. The Map Switcher hand-off reader moved to `startupState.ts`.
- Tests: 66 pass (7 new: the extension with the widget never opened, a view that appears late, a portal item default, the Map Switcher priority, a failed load, the manifest entry, and a widget opened after the extension applied the default).


## 1.23.2 (2026-11-17)

- Fixed: starring a new default in the settings did not switch the map in the Builder preview. The default was applied once per map view and then never again, so only a reload showed it. The widget now remembers which default it applied and applies again when the configured default changes. Everything else is as before: the default still applies once on load, reordering or editing other entries does not override a basemap the user picked, a published app's config never changes at runtime, and a basemap carried over by Map Switcher still wins on load.


## 1.23.1 (2026-11-17)

- Fixed: a secured VectorTileServer (for example an ArcGIS Online hosted tile service that is not public) could not be added from its URL. The settings probe is an anonymous request, the service answered 499 Token Required, and auto-detect refused the URL even though a VectorTileServer is a vector tile layer whatever the description says. Auto-detect now falls back to the type the URL itself names (VectorTileServer, WMS, WMTS) when the description cannot be read, adds the entry with the title from the URL, and says so in the notice. Map and image services still need the description, since cached and dynamic look the same in the URL; pick the type by hand for a secured one. The layer itself signs in through the app at runtime, so the app user needs access to the service.


## 1.23.0 (2026-11-06)

- Added: edit a Selected Basemaps entry in place. A pencil on each card opens the title and thumbnail, and for a URL entry also the service URL and layer type, with Save and Cancel (Enter and Escape work too). Changing the URL re-reads the service, recomputes the entry id from the new address, keeps the list position and moves the default along; a blanked title is read from the service again. Portal items get title and thumbnail only. Asked for on the Community thread after 1.22.0.
- Added: thumbnail from a file. Both the Add Basemap from URL form and the edit form take an image file as well as an image URL. The file is resized on a canvas to the card size (300 x 225, cover crop) and stored as a small JPEG data URL in the widget config, roughly 10 to 20 KB, so it needs no upload and travels with the XML export. Files over 10 MB are refused.
- Changed: the title and thumbnail typed in the settings now win over what the portal item carries, so an edited title or a picked thumbnail shows on the card. Before, the portal item's title always won.
- Settings: the add handler and the edit handler share one service resolver (`resolveServiceUrl`).
- Translations: 13 new settings strings. Run `exb-i18n sync` before publishing.
- Tests: 57 pass (4 new: cover crop and thumbnail normalizing, editing a portal item, editing a URL entry including a changed address, runtime precedence).


## 1.22.0 (2026-11-06)

- Added: basemaps by service URL. A new **Add Basemap from URL** settings section takes a REST endpoint for a cached or dynamic ArcGIS map service, an image service, a vector tile service, or a WMS or WMTS endpoint, the same job as "Add basemap from URL" in the out of the box gallery (asked for on the Community thread). Auto-detect reads the ArcGIS service description to choose the layer class and title; a type can be chosen by hand when the service cannot be reached from the Builder. Each entry gets a stable `url-` id, so favorites, the default and the XML round trip keep working. Runtime builds one base layer from the matching Maps SDK class and sets `Basemap.id`, live sync matches on that id when there is no portal item (and only on ids this gallery minted, so a web map's own basemap no longer reads as selected), and compare builds a fresh layer from the URL. The runtime probe uses `esri/request`, so a secured service is asked with the same sign-in the layer will use. XML export writes `<url>` and `<layerType>`; import recomputes the id and validates the type.
- Added: `src/runtime/basemapSource.ts` (pure helpers, shared with the settings panel, no esri imports) and `src/runtime/basemapFactory.ts` (the one place a gallery entry becomes a `Basemap`, for portal items and URLs alike).
- Fixed: the test suite had been failing since 1.21.6 (tsconfig moved to `react-jsx`), 1.21.9 (the Map Switcher hand-off read `window.location` on module load) and the October compare bar changes (no `title` on the compare button, slider label wording, `destroySwipe` detaching through `parentElement`). The widget now guards `window.location`, and the tests assert the current contract instead of the September one. 53 tests pass, including 19 new ones for URL handling, the factory, live sync, compare and the settings form and XML round trip.
- Fixed: `package-lock.json` had stayed at 1.21.4 while the manifest moved on; all three version fields are 1.22.0.
- Beacon: `apply` and `compare` actions carry `url` or `item` as the detail (a fixed mode name, never the URL itself).
- Settings layout: the Add Basemap from URL fields stack label over control at full width, with Title and Thumbnail URL under an Optional divider and a full-width Add basemap button. The earlier side-by-side Layer type row squeezed its label into a one-letter column in the narrow settings panel.
- Translations: 27 new settings strings in `src/setting/translations/default.ts`. Run `exb-i18n sync` before publishing so the 39 locale files pick up the English fill (playbook 20.6). No runtime strings changed.


## 1.21.10 (2026-10-02)

- Console: removed all `console.warn` and `console.error` calls from the runtime and settings. Load, preload, compare and swipe errors go to the beacon instead; the gallery's on-screen failed count and compare error messages are unchanged.

## 1.21.9 (2026-10-02)

- Added: works with Map Switcher 1.1.0 to keep the basemap when switching apps. If the user arrives through Map Switcher with a basemap that is in this gallery, the gallery applies it and marks it active instead of the configured default. If the carried basemap is not in this gallery (for example one picked in the Esri Basemap Gallery), the gallery skips its default and leaves the map to Map Switcher. With no carried basemap, the default behaves as before.

## 1.21.7 (2026-09-18)

- Settings: a **Show help guide** option. Turn it off and the question-mark button and the first-run hint both disappear; the guide itself is untouched. Undefined means on, so apps configured before this release keep their help button.

## 1.21.6 (2026-09-18)

- Security: the beacon's session id now falls back to `crypto.getRandomValues` and then to a clock value instead of `Math.random`, which CodeQL flags as insecure randomness (shared beacon 1.1.1). The id only groups one page load's events; it is never a secret or a credential.
- Build: `tsconfig.json` is `jsx: react-jsx` with `jsxImportSource: @emotion/react`, matching the Experience Builder client. ts-loader reads the widget tsconfig, and the previous classic `jsx: react` setting made the settings panel and runtime fail with "Cannot convert undefined or null to object" after a full rebuild. No functional change.

## 1.21.5 (2026-09-18)

- Added: anonymous usage and error telemetry (shared beacon module; off unless the portal publishes an exb-beacon-sink table; telemetry: false in config disables it).

## 1.21.4 - 2026-09-17

### Changed

- Packaging: the Visual Studio editor shims are no longer in the release zip.
  `publish.ps1` now stages a copy of the widget, removes `src/exb-editor-shims.d.ts`,
  `src/vendor-shims.d.ts`, `src/runtime/esri.d.ts` and `tests`, and zips that. The files
  stay in the GitHub repository. Their ambient `declare module` blocks are not
  file-scoped, so in a downstream `your-extensions` folder they rewrote the react, jimu
  and esri types for every other widget and flooded the type checker with errors.
- `publish.ps1` refuses to build a zip if an ambient shim survives the staging step, and
  prints one line per file it leaves out.
- README: the download step says what the zip omits, the clone step says which file to
  delete, and the install step warns that `npm i -g pnpm` run inside `client` or `server`
  can write junk dependencies into that folder's `package.json`.

### Validation

- `tsc -p .` zero errors; 34 automated tests pass.
- Release staging was simulated against the current file list: both ambient shims and the
  tests folder are removed, `manifest.json` stays directly inside the widget folder, and
  the only remaining `.d.ts` is the comments-only `src/setting/emotion-jsx-runtime.d.ts`.
- No runtime source changed in this release.


## 1.21.3 - 2026-09-10

### Added

- While a comparison is active, the current basemap card shows a "Right" badge (primary
  color) to match the "Left" badge on the compared basemap. Its aria-label and tooltip
  say so, and the guide's compare section mentions both badges.


## 1.21.2 - 2026-09-10

### Fixed

- The map could not be panned or zoomed while compare was on. The `<arcgis-swipe>` host
  added through `view.ui` received `pointer-events: auto` and covered the view. The widget
  now sets `pointer-events: none` on the host (inline, applied again on `arcgisReady`) and
  adds a stylesheet to the component's shadow root that keeps only the divider and handle
  interactive. Dragging the divider still works; the slider is unaffected.


## 1.21.1 - 2026-09-10

### Changed

- The header row (filter, Compare, Help) and the compare bar sit in a `.gallery-sticky`
  wrapper that stays visible while the gallery scrolls.
- Compare is a labeled tool button (icon plus "Compare", outlined) instead of an icon-only
  tertiary button. While compare is on it is filled and reads "Close". Both states have a
  tooltip. Titles, aria-labels, and aria-pressed are unchanged.

### Validation

- `tsc -p .` zero errors; 34 automated tests pass (header tests extended for the wrapper,
  label, button type, and sticky CSS). No live Experience Builder build was run here.


## 1.21.0 - 2026-09-10

### Added

- Compare two basemaps. A compare button in the header (Calcite `compare` icon) turns
  compare on. Choosing a basemap then loads it as map layers behind an ArcGIS Maps SDK
  `<arcgis-swipe>` divider, with the current basemap on the right. A `CalciteSlider`
  below the header and the on-map divider drive each other.
- Keyboard: C on a focused basemap compares it. Enter and Space choose the left side while
  compare is on. Screen-reader announcements for every compare state.
- A `Compare basemaps` switch in the Appearance settings (`enableCompare`, default on),
  written to and read from the XML export as `<enableCompare>`.
- Guide content: a "Compare two basemaps" section, keyboard lines, two troubleshooting
  lines while compare is on, and a Good to know line. All gated on the live compare state.
- Tests: compare guide gating across 16,384 flag combinations, and widget tests for the
  header button, slider and divider two-way position, layer add/remove/destroy, replacing
  the left side, closing compare, the C key, and the settings switch.

### Changed

- Header order is filter, compare, Help. The compare button appears only when the gallery
  is shown and compare is enabled.
- `src/vendor-shims.d.ts` declares `arcgis-map-components`, `CalciteSlider`, and
  `esri/core/Collection` for the editor-only type check.
- Test mocks cover the new shared-library imports. No runtime dependencies were added.

### Credits

- The compare idea comes from Nicholas Cramer's modified out of the box Basemap Gallery
  widget (opacity blend of two basemaps with a range slider). This release adapts it to
  a side by side divider.

### Notes

- `arcgis-slider` (`@arcgis/common-components`) was evaluated and not used: Experience
  Builder 1.21 does not externalize that package, so importing it would bundle a private
  copy. `arcgis-swipe` and Calcite are both shared externals.
- The shared HelpPopup, FirstRunHint, theme, and editor master are unchanged.

### Validation

- TypeScript 5.8.3: `tsc -p . --noEmit` passed with zero errors.
- Node 22: all 33 automated tests passed.
- A live Experience Builder build and browser check of the divider were not run here.
  See README "Compare basemaps" and docs/HELP_GUIDE.md for the live checks.


## 1.20.2 - 2026-09-10

### Fixed

- Neutralized the obsolete settings-only Emotion JSX shim. Its explicit re-export of
  `react/jsx-runtime` still caused a read of the real React JSX declaration file even
  though the widget already used classic JSX and `skipLibCheck`.
- Kept `src/setting/emotion-jsx-runtime.d.ts` as a comments-only file so overwrite
  installations replace the obsolete declaration instead of leaving it behind.

### Added

- Four editor-isolation regression tests, including a positive control that restores
  the old shim and reproduces the blocked-file read.
- Visual Studio cache/reopen instructions and a technical note in `docs/EDITOR_FIX.md`.

### Preserved

- All runtime source, shared help components, inline filter/Help layout, and settings
  component source are byte-identical to 1.20.1.
- Widget-level tsconfig, the copied editor master, vendor shims, configuration,
  dependency resolutions, and manifest exbVersion are unchanged.

### Validation

- TypeScript 5.8.3: `tsc -p . --noEmit` passed with zero errors.
- Node 22.16.0: all 29 automated tests passed.
- The old shim triggered a blocked JSX type-file read in the compiler-host fixture.
  The patched declarations made zero such reads, both with only React type files
  present and with React/Emotion packages also present.
- This is a simulated blocked-file regression, not a Windows Visual Studio or live
  Experience Builder test. Those environments were not available here.

## 1.20.1 - 2026-09-10

### Fixed

- Filter basemaps and the question-mark Help button now share one compact header row.
- The filter can shrink in narrow panels while the Help button keeps its size at the right.
- Removed the separate filter row. Help remains available when filtering is not shown.

### Preserved

- Shared HelpPopup, FirstRunHint, theme tokens, help text, and hint storage behavior.
- Existing filter threshold, search handler, gallery selection, favorites, and basemap loading.
- Builder settings, dependency declarations, editor configuration, and manifest exbVersion.

### Validation

- The local TypeScript check passed with zero errors; all 25 automated tests passed.
- Added header regressions for grid/list views, filtering, Help, and hidden-filter states.
- A real Experience Builder build and live browser layout check were not run here.

## 1.20.0 - 2026-09-10

### Added

- Top-right Help button using the shared Calcite question icon and jimu-ui guide.
- Search with match highlighting and a one-section-at-a-time accordion.
- Basemap-specific, translated help for available controls and the current loading/error state.
- Dismissible first-run hint, saved per widget and browser, with guarded storage access.
- Shared theme tokens and reference-preserving guide presentation from WIDGETHANDOFF.md.
- Automated guide-content, handler, storage, presentation-consistency, and packaging tests.

### Changed

- Widget, package, and npm lockfile root version metadata now agree at 1.20.0.
- Search, favorite, and active-basemap labels now read identical wording from translations.
- Editor-only TypeScript configuration uses the handoff's self-contained classic-JSX setup.
- The shared editor shim is copied unchanged from the published Property Report reference.
- Existing runtime and settings JSX receive explicit Emotion JSX and React.Fragment pragmas.
- Settings props use the handoff's local structural type. Settings logic is unchanged.

### Preserved

- Basemap loading, TileLayer warm-up, default-basemap application, selection, and map watching.
- Favorites storage and ordering, search threshold, keyboard navigation, and gallery CSS.
- Existing configuration schema, default config, widget name, and manifest exbVersion.
- Existing dependency resolutions. Only stale root-version metadata in package-lock.json changed.

### Validation

- TypeScript 5.8.3: `tsc -p .` passed with zero errors using editor-only declarations.
- Node 22.16.0: all 21 automated tests passed, including content checks for 4,096 flag combinations.
- Guide and theme hashes match the supplied Markdown's code blocks.
- The shared editor shim matches the fetched reference's Git blob ID.
- Original gallery logic/CSS, settings component body, and default config compared unchanged.
- A real Experience Builder webpack build and live desktop/mobile app test were not available here.
