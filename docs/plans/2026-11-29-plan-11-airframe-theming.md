# Plan 11: Airframe-Themed Wireframes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When `starboard.yaml` links an Airframe design system, wireframes keep their shapes, but their colours, type, spacing and radii come from the design system's built token values. A switcher in the app picks the mode, such as light or dark and the density.

**Architecture:**
- A new Go package, `internal/design`, finds and reads Airframe's built JSON contract, which is `tokens.json` with `version: 1`. It resolves a fixed set of wireframe roles to concrete values for a chosen mode, giving a `design.Theme`. Starboard never runs Airframe.
- The renderer's hard-coded style constants become a `render.Style` value. `NeutralStyle` is exactly today's constants, so every existing output stays byte-identical. A theme produces another `Style`.
- `core`'s `render`, `renderMany` and `renderLayout` take an optional theme request (`{modes}`). The model reports the linked design's mode axes, so the app can offer a switcher. The CLI renders neutral unless asked with `--theme`.
- Lint gains rules for a missing or unreadable contract and for a mapped token that is missing or of the wrong type.
- The web app adds a theme switcher to the Screens toolbar and the gallery head. It passes the theme to core, and adds the mode and a hash of the contract to the thumbnail cache key.

**Tech Stack:** Go (core, renderer, lint, CLI, wasm bridge), TypeScript, Preact and `@preact/signals`, Vitest, Playwright with axe.

**Spec:** [`docs/specs/2026-11-29-visual-editing-design.md`](../specs/2026-11-29-visual-editing-design.md): Project 3, "What this changes" (the reversed styling non-goal), and *Rulings from the builder check* 9.

## Global Constraints

- Every new `.go`, `.ts`, `.tsx` and `.css` file has the AGPL SPDX header and `Copyright 2026 C65 LLC`.
- The repo is public: no local paths or usernames in committed files.
- **One renderer** (anti-goal "two renderers"):
  - Core's SVG is the only picture.
  - The app never recolours or restyles the wireframe itself. It passes a theme to core.
  - The wireframe stays an `<img>` (ruling 8).
- **Opt-in and byte-stable:**
  - A project without `design:` renders byte-identically to today, in every output: CLI, generated wireframes, `docs/reference/kinds`, goldens, the app.
  - With `design:` linked, the CLI's `starboard render` and `starboard generate` still render neutral unless `--theme` is passed.
- **Shapes stay:** a theme changes colours, fonts, font sizes, gaps, padding and region radii only. Region kinds, nesting, order and the frame's form-factor outline are unchanged. Sizes that follow from font size and spacing may change.
- **Starboard never runs Airframe** and never writes into the design system's folder.
- **The design system lives inside the project folder** (non-goal). A `design.path` that leaves it is refused like any other invalid path.
- **The VS Code panel** reads only what `core.Scope` names. It still refuses any core argument it doesn't validate.
- **Long tasks:** no main-thread task of 100 ms or more at the CI runner's speed (`e2e/cpu.ts`, `runAtRunnerSpeed`). This includes switching the theme on the 300-screen gallery.
- **Accessibility:** axe finds nothing in light or dark, with the switcher shown. Canvas outlines and indicators keep at least 3:1 contrast against the themed wireframe surface, in every mode.
- **Flakes:** a flaky test is made deterministic, never retried or waited out.
- **Toolchain:**
  - Node 24 via fnm (`fnm use 24.22.3`);
  - pnpm only as `corepack pnpm` from `web/`;
  - Playwright always with `CI=1`.
- **Gate:** `make ci web-test`, the web Playwright suite in all three browsers, `CI=1 make site`, and `make vscode-test` whenever `vscode-messages.ts` or `panel.ts` changes. That last one runs from a short-path worktree, because it fails with ENOTSOCK in a long path.
- **Commits:**
  - Author `Don Albrecht <107735+dalbrecht@users.noreply.github.com>`.
  - Each message ends `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - Stage files by name. Never force-push.

## The Airframe contract (facts the plan relies on)

Read from Airframe's emitter (`internal/emit/json.go` in the Airframe repo) and its committed fixtures:

- **Where it is.**
  - The file is `<content>/generated/json/tokens.json`, relative to the folder holding `airframe.yaml`. `<content>` is `airframe.yaml`'s `content:` key.
  - A platform can override the location with `platforms.<name>.out.json`.
  - JSON is written only if some platform lists `json` in its `emit:` list.
- **Its shape.** Top-level keys:
  - `$comment`;
  - `version`, which is `1`;
  - `modes`: `{axis: {values: [..], base: "<value>"}}`;
  - `tokens`: `{name: {type, tier?, component?, value, modes?}}`.
- **Values.**
  - `value` is the all-bases resolved value.
  - `modes` maps a mode key (`axis:value` pairs joined by `+`, e.g. `appearance:dark+density:compact`) to a resolved value.
  - The rule is "most matching pairs wins". The base key is never listed.
  - Aliases are already resolved.
- **Formats.**
  - Colours are `{colorSpace, components, alpha?}`, usually `oklch`.
  - Dimensions are `{value, unit}`, with `px` or `rem`.
  - `fontFamily` is a string array. `fontWeight` is a number.
- **Token names are the project's own.** Airframe enforces no vocabulary for surface, text and so on. Its fixtures use `surface`, `ink`, `border`, `accent`, `gap-sm`, `font-sans`.

## Rulings in this plan (author's calls, not in the spec)

1. **The link.**
   - `design:` is a mapping. `path` (required) is the Airframe project folder, the one holding `airframe.yaml`.
   - `contract` (optional) is the contract file relative to `path`. When it is absent, Starboard reads `airframe.yaml`. It takes the first platform, in file order, whose `emit` includes `json`, and uses its `out.json` if set, otherwise `<content>/generated/json/tokens.json`.
   - `tokens` (optional) maps a role to a token name.
2. **Roles.**
   - The fixed roles and their default token names are in Task 1's table.
   - A role whose token the project names **explicitly** but the contract lacks is a finding.
   - A role left at its default whose token is absent silently keeps the neutral value. No vocabulary is enforced, so a design system that names nothing `ink` still gets the colours it does have.
3. **Derived values.**
   - The roles don't cover every neutral constant. Those are derived from the roles:
     - region fill = surface mixed 8% toward text;
     - strong fill = 22% toward text;
     - name text = text at 0.7 opacity;
     - outline and badge = accent.
   - `pad` = spacing ÷ 2, rounded.
   - `caption` = text size + 4.
   - name size = round(0.75 × text size).
   - dialog radius = 3 × radius.
   - Mixing is done in OKLab, so it is deterministic.
4. **Colour output.** Core converts every colour to sRGB hex (`#RRGGBB`), clipping to the gamut component by component. Alpha below 1 is written as `#RRGGBBAA`. The CLI's SVG then opens in any viewer, including ones without `oklch()`. `oklch` and `srgb` colour spaces are supported; any other is a `design-token-invalid` finding, and the role stays neutral.
5. **Units.**
   - `px` is used as is; `rem` × 16.
   - Any other unit is `design-token-invalid`.
   - Values are clamped to sane ranges:
     - spacing 0–48;
     - radius 0–24;
     - text size 8–32.
6. **Modes.**
   - A theme request is `{modes: {axis: value}}`. An axis it doesn't name takes its base.
   - The switcher shows one control per contract axis that has values, such as appearance and density, plus a "Neutral" choice.
   - In the app, themed rendering at the base modes is the default when a design is linked.
   - The choice persists per viewer in `localStorage` (wrapped in try/catch), keyed by the project's `design.path`.
7. **Lint rules** are quality rules with default severity `error`, so a project can downgrade them under `lint.rules`:
   - `design-missing`: the path, `airframe.yaml` or the contract is missing; no platform emits JSON; the JSON is invalid; or `version` is not 1;
   - `design-token-missing`: an explicitly mapped token is absent;
   - `design-token-invalid`: a token has the wrong type, an unsupported unit or an unsupported colour space.
8. **Canvas contrast.**
   - `renderLayout`'s result gains `surface` (the hex the frame is filled with).
   - The canvas picks its outline and indicator colours from two fixed sets: dark ink for a light surface and light ink for a dark one, by relative luminance at 0.5.
   - Both sets are asserted to be ≥3:1 against the surface.

## Review Focus

1. **Dark mode on the canvas.** With `appearance: dark`, the wireframe's surface is dark. Selection, hover, focus and drop indicators stay visible (≥3:1), and label text stays readable. Owner: Task 5, `theme.spec.ts` "dark canvas contrast".
2. **The design system rebuilt on disk** (another editor, or the desktop app's watcher). The canvas and the gallery thumbnails redraw with the new values; unchanged screens in the same theme don't redraw twice. Owner: Task 2 (Scope reads the contract, so it is stamped) and Task 5 (cache key), `theme.spec.ts` "contract changed".
3. **A contract that lacks tokens or has the wrong type** (a colour token mapped to `spacing`, a `vh` unit, a `display-p3` colour). Rendering never fails: each bad role stays neutral, and lint names each one. Owner: Task 1 (`design_test.go` "fallback") and Task 2 (rule tests).
4. **A project without `design:`.** Every output is byte-identical to before this plan: goldens, CLI, `make docs-kinds-check`, `make examples-check`. The app shows no switcher. Owner: Task 3 (golden byte-identity) and Task 5 (`theme.spec.ts` "no design, no switcher").
5. **`design.path: ../elsewhere`, or an absolute path.** It is refused as `path-invalid`, nothing outside the project is read, and the VS Code panel never receives it. Owner: Task 2, `rules_files` test "design path escapes".

---

### Task 1: The design contract and the `design:` config key

**Files:**
- Create:
  - `internal/design/design.go`, holding `Locate`, `Parse`, `Contract`, `Resolve` and `Theme`;
  - `internal/design/color.go`, holding OKLCH↔sRGB, OKLab mixing and hex;
  - `internal/design/design_test.go` and `internal/design/color_test.go`;
  - `internal/design/testdata/`, holding a hand-written `airframe.yaml` and `design-system/generated/json/tokens.json` in Airframe's v1 shape. The axes are `appearance: [light, dark]` (base `light`) and `density: [compact, standard, relaxed]` (base `standard`). The tokens cover every default role.
- Modify:
  - `internal/config/config.go`: `Design` on `Config`, `"design"` in `topKeys`, a `root()` case and `designKeys`;
  - `internal/schema/config.schema.json`, adding a `design` property with `additionalProperties: false`;
  - `internal/format/yaml.go`, ordering `design` after `areas` and before `lint`;
  - `docs/reference/starboard-yaml.md`, with a `design` section and its keys table row.

**Interfaces:**
- Produces:
  - `config.Design{Path string; Contract string; Tokens map[string]string; Line int}`, plus `Config.Design *config.Design`. `Design` is nil when the key is absent.
  - `design.Roles`: an ordered `[]Role{Name, Type, Default}`, as below.
  - `design.Locate(fsys fs.FS, d config.Design) (contractPath string, err error)`. The path is relative to the project root.
  - `design.Parse(data []byte) (*Contract, error)`, where `Contract{Version int; Axes []Axis; Tokens map[string]Token}` and `Axis{Name string; Values []string; Base string}`. `Axes` follow the file's key order.
  - `design.Resolve(c *Contract, tokens map[string]string, modes map[string]string) (Theme, []Problem)`.
    - `Theme{Surface, Text, Border, Accent string /* hex, "" = neutral */; Spacing, Radius, TextSize float64 /* px, 0 = neutral */; Font string /* CSS font-family list, "" = neutral */}`.
    - `Problem{Role, Token, Kind string /* "missing" | "invalid" */; Explicit bool; Message string}`.

| Role | Token type | Default token | Drives |
| --- | --- | --- | --- |
| `surface` | color | `surface` | frame and panel background (today `white`) |
| `text` | color | `ink` | label text (today `labelFill`), and the derived name text and fills |
| `border` | color | `border` | strokes (today `stroke`) |
| `accent` | color | `accent` | highlight outline and badge (today `outline`) |
| `spacing` | dimension | `gap-sm` | `gap`, and the derived `pad` |
| `radius` | dimension | `radius-sm` | `radiusBox`, and the derived dialog radius |
| `font` | fontFamily | `font-sans` | `labelFont` and `nameFont` |
| `text-size` | dimension | `text-sm` | `labelSize`, and the derived `nameSize` and `caption` |

- [ ] **Step 1: Write failing tests.**
  - `config_test.go`:
    - `design: {path: brand}` parses, with `Contract` and `Tokens` empty.
    - An unknown key under `design` is `config-invalid`.
    - `design: brand` (a scalar) is `config-invalid`.
  - `format` golden: `starboard fmt` writes `design` between `areas` and `lint`.
  - `design_test.go`:
    - `TestLocateDefault`: the fixture's `airframe.yaml` with `content: design-system` and a JSON platform gives `brand/design-system/generated/json/tokens.json`.
    - `TestLocateOut`: `out: {json: build/t.json}` wins.
    - `TestLocateNoJSON`: no platform emits JSON, so an error says "no platform emits json".
    - `TestLocateContractKey`: `Contract` set skips `airframe.yaml`.
    - `TestParseVersion`: `version: 2` is an error naming the version.
    - `TestResolveBase`: base modes give the fixture's base hexes.
    - `TestResolveMostPairsWins`: given `{appearance: dark, density: compact}`, a token with keys `appearance:dark` and `appearance:dark+density:compact` takes the second.
    - `TestResolveFallback`: a missing default token gives `""` or 0 and no Problem. A missing explicit token gives Problem `missing` with `Explicit: true`. A colour token mapped to `spacing` gives Problem `invalid`.
    - `TestResolveUnits`: `rem` is multiplied by 16. `vh` is invalid. Clamping is to the ranges in ruling 5.
  - `color_test.go`:
    - Known OKLCH→hex pairs: `oklch(1 0 0)` is `#ffffff`; `oklch(0 0 0)` is `#000000`; `oklch(0.628 0.258 29.23)` is about `#ff0000` ±1 per channel.
    - An out-of-gamut colour clips.
    - Alpha 0.5 gives an `80` suffix.
    - `display-p3` is an error.
- [ ] **Step 2: Run** `go test ./internal/config ./internal/design ./internal/format`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Parse `airframe.yaml` with `yaml.v3` into a struct holding only `content` and `platforms` (`emit`, `out`). `out` can be a string or a map, and only `out.json` matters.
  - Use Björn Ottosson's OKLab matrices for the conversion.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): read an Airframe design system's built token contract`.

### Task 2: Lint, scope and the model's design summary

**Files:**
- Modify:
  - `internal/lint/lint.go` (`allRules`) and a new `internal/lint/rules_design.go`;
  - `internal/diag/diag.go` (`QualityRules`);
  - `internal/lint/rules_files.go`, so that `rulePathInvalid` checks `design.path` and `design.contract`, and `ruleFileMissing` covers `design.path`;
  - `core/scope.go`: `reach()` puts `<path>/airframe.yaml` and the located contract in `Read`;
  - `core/core.go`: `Model` gains `Design *DesignInfo`.
- Create: `docs/rules/design-missing.md`, `docs/rules/design-token-missing.md` and `docs/rules/design-token-invalid.md`.
- Test: `internal/lint/rules_design_test.go`, plus the existing `core/scope_test.go`, `core/core_test.go` and `internal/lint/docs_test.go`.

**Interfaces:**
- Consumes: Task 1's `config.Design`, `design.Locate`, `design.Parse` and `design.Resolve`.
- Produces:
  - `core.DesignInfo{Path, Contract string; Hash string; Axes []design.Axis; Ok bool}`, as JSON `{path, contract, hash, axes:[{name, values, base}], ok}`.
    - `Hash` is a hex FNV-64a of the contract file's bytes. It is `""` when the contract is unreadable.
    - `Ok` is false when `design-missing` would fire.
  - The rule IDs `design-missing`, `design-token-missing` and `design-token-invalid`, reported on `starboard.yaml` at the `design` key's line, or at the line of the `tokens.<role>` value when there is one.

- [ ] **Step 1: Write failing tests.**
  - `rules_design_test.go` table, with each case reporting its rule once and with the right line:
    - path missing;
    - `airframe.yaml` missing;
    - no JSON platform;
    - contract missing;
    - invalid JSON;
    - `version: 2`;
    - `tokens: {text: brand-ink}` absent;
    - `tokens: {spacing: accent}` (a colour);
    - a `vh` spacing;
    - a `display-p3` accent.
  - A default-named token that is absent reports nothing.
  - `rules_files`: "design path escapes". `design.path: ../x` and `/abs` are `path-invalid`, and `Scope` names nothing outside the root.
  - `scope_test.go`: with `design:` linked, `Read` contains `brand/airframe.yaml` and the contract path.
  - `core_test.go`: `Model(...).Design` has the fixture's axes in file order, `ok: true`, and a stable hash. Without `design:`, `Design` is nil and `model`'s JSON has no `design` key.
- [ ] **Step 2: Run** `go test ./internal/lint ./core`. Expected: FAIL.
- [ ] **Step 3: Implement** the rules, scope and model field.
  - Lint reads the contract through `p.FS`, as `loadVocabulary` does.
  - Each rule page follows the existing `docs/rules/*.md` shape: what, why, fix, and an example.
- [ ] **Step 4: Run** `go test ./...`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(lint): check a linked design system and its mapped tokens`.

### Task 3: Theming the renderer, core and the CLI

**Files:**
- Modify:
  - `internal/render/render.go`: the style constants at 21-52 become `type Style struct{...}` and `var NeutralStyle = Style{...}`, holding today's exact values. `renderer` carries a `Style`. `WireframeBoxes`, `Wireframe` and `WireframeHighlighted` gain a final `st Style` parameter.
  - `internal/render/theme.go` (new): `FromTheme(t design.Theme) Style`. An empty field keeps the neutral value. It applies ruling 3's derivations.
  - The call sites: `internal/cli/cli.go:~796`, `internal/generate/generate.go:~62` and `core/walkthrough.go:~61`, which pass `NeutralStyle`.
  - `core/core.go`: `Theme{Modes map[string]string}`.
    - `Render`, `RenderHighlighted`, `RenderLayout` and `RenderMany` gain a final `theme *Theme` parameter, where nil means neutral.
    - `Layout` gains `Surface string`.
    - A theme given when the project has no usable design renders neutral, with no error.
  - `internal/wasmbridge/bridge.go`: `render`, `renderMany` and `renderLayout` accept an optional `theme: {modes}`.
  - `internal/cli/cli.go`: `starboard render` gains `--theme` (themed at the base modes) and a repeatable `--mode axis=value`, which implies `--theme`. With no design linked, `--theme` exits 2 with "no design system linked".
  - `docs/reference/cli.md` and `docs/reference/core.md`.
- Test:
  - `internal/render/render_test.go`;
  - `internal/render/testdata/themed-*.svg`, new goldens;
  - `core/core_test.go`;
  - `internal/wasmbridge/bridge_test.go`;
  - `internal/cli/cli_test.go`, or the existing txtar CLI tests.

**Interfaces:**
- Consumes: Task 1's `design.Resolve` and `design.Theme`, and Task 2's located contract.
- Produces: `core.Theme`, `Layout.Surface`, and a bridge argument `theme?: {modes: Record<string,string>}` on all three render calls.

- [ ] **Step 1: Write failing tests.**
  - `TestNeutralStyleIsToday`: every existing golden is unchanged, with no `-update` and `NeutralStyle` passed.
  - `TestThemedGolden`: `themed-tab-phone-light.svg` and `themed-tab-phone-dark-compact.svg` from the fixture.
  - Asserts on the themed goldens:
    - the frame fill is the surface hex;
    - no neutral colour constant appears;
    - every region kind and every `data-path` of the neutral render appears, in the same order.
  - `TestThemeKeepsBoxesInRoot`: with text size 1.25rem and spacing 1rem, every region box stays inside the root.
  - `core_test.go`:
    - `RenderLayout` with a dark theme returns the dark `Surface`.
    - A nil theme equals today's bytes.
    - A theme on a project with no design is neutral.
  - Bridge: an unknown field inside `theme` is refused.
  - CLI:
    - `starboard render s --theme` differs from plain `render`.
    - `--mode appearance=dark` differs from `--theme`.
    - Plain `render` is byte-identical to before.
- [ ] **Step 2: Run** `go test ./...`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Write the themed goldens with `go test ./internal/render -update` only after the assertions in Step 1 pass on them.
  - Rebuild the committed wasm the way `make web-test` does.
- [ ] **Step 4: Run** `make ci`. It includes `docs-kinds-check` and `examples-check`, and both stay unchanged. Then run `go test ./...`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): render wireframes in a design system's tokens, on request`.

### Task 4: Clients: core types, the VS Code panel and the desktop watcher

**Files:**
- Modify:
  - `web/core/src/{types,client,protocol}.ts`:
    - `Theme`;
    - `DesignInfo` on the model type;
    - `surface` on `RenderLayout`;
    - an optional `theme` argument on `render`, `renderMany` and `renderLayout`.
  - `web/app/src/core-proxy.ts`, forwarding `theme`.
  - `web/app/src/host/vscode-messages.ts`: the validators accept an optional `theme` that is exactly `{modes}`, with string values, at most 8 axes and names of at most 64 chars. Anything else is refused.
  - `web/vscode/src/panel.ts`, the `core()` switch cases.
  - `web/desktop/src-tauri/src/watch.rs`: when the design's contract lives under a folder in `SKIPPED_DIRS` (`build`, `dist`, `out` …), a change to that file still counts as news. Done by passing the watcher the scope's named files. The page's `checkDisk` already stats files the app has read.
- Test:
  - `web/core/test/core.test.ts`;
  - `web/vscode` unit tests for the validators;
  - the `make vscode-test` integration test: a themed `renderLayout` returns the dark surface, and a `theme` with an extra field is refused;
  - a `watch.rs` unit test: a change under `build/` to the named contract is reported, and other `build/` changes are not.

**Interfaces:**
- Consumes: Task 3's bridge argument and Task 2's `DesignInfo`.
- Produces:
  - TS `Theme = { modes: Record<string, string> }`.
  - `DesignInfo`, mirroring Task 2's JSON.
  - `RenderLayout.surface: string`.
  - `renderMany(files, reqs, theme?)`, `renderLayout(files, screen, formFactor, theme?)` and `render(files, screen, formFactor, region?, theme?)`.

- [ ] **Step 1: Write failing tests** as listed above.
- [ ] **Step 2: Run** `corepack pnpm -r test` from `web/`, and `cargo test` in `web/desktop/src-tauri`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `make ci web-test`, the desktop tests, and `make vscode-test` from a short-path worktree. Expected: PASS.
- [ ] **Step 5: Commit** `feat(clients): pass a theme to core from every client`.

### Task 5: The switcher, the cache key and the canvas

**Files:**
- Create:
  - `web/app/src/components/ThemeSwitcher.tsx`;
  - `web/app/src/state/theme.ts`, holding the `theme` signal (`Theme | null`, where null means Neutral), persistence and the reset when the project changes;
  - `web/app/e2e/theme.spec.ts`;
  - an e2e fixture project with a linked design, made from Task 1's testdata.
- Modify:
  - `Toolbar.tsx`, which mounts the switcher after the form-factor tabs;
  - `Gallery.tsx`, which mounts it in `gallery__head`;
  - `gallery/thumbs.ts`: `thumbKey(screen, config, formFactor, theme, contractHash)`, with `flush()` passing `theme` to `renderMany`;
  - `Canvas.tsx`, which passes `theme` to `renderLayout`, adds it to the effect's dependencies, and picks the outline set from `layout.surface` (ruling 8);
  - `views/canvas.css`, which drops the forced white stage background in favour of the drawing's own surface, and holds the two outline sets as tokens;
  - `Wireframe.tsx` and `RefChip.tsx`, which pass `theme`;
  - `views/screens.css` and `views/gallery.css`.

**Interfaces:**
- Consumes: Task 4's TS API, and `model.design` (`DesignInfo | undefined`).
- Produces: `theme` (a signal) and `<ThemeSwitcher design={model.design} />`.
  - The switcher is a labelled group named "Wireframe theme", holding one `<select>` per axis, labelled with the axis name, plus a "Neutral" checkbox.
  - Every change is announced in the existing status region: "Wireframe theme: dark, compact" or "Wireframe theme: neutral".

- [ ] **Step 1: Write the failing e2e** in `theme.spec.ts`:
  - "no design, no switcher": the existing fixtures show no switcher, and the thumbnails' `src` bytes are unchanged.
  - "themed by default": the linked fixture's canvas image is the base-modes SVG. Its `<img>` `src` decodes to an SVG whose frame fill is the fixture's light surface.
  - "switch to dark": choose `dark`. The canvas redraws, the status announces it, the gallery thumbnails redraw, and every key changes.
  - "neutral": check Neutral, and the image equals the unthemed render.
  - "dark canvas contrast": in dark, the computed outline colour of the selected, hover and focused option and of a drop indicator is ≥3:1 against `layout.surface`.
  - "contract changed": rewrite the contract in the memory host. The canvas redraws, and thumbnails redraw once each.
  - "persists": reload, and the choice is restored for that project only.
  - axe, light and dark, with the switcher open.
  - Perf: on the 300-screen gallery, switching density shows no long task ≥100 ms at runner speed.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `make ci web-test` and the full Playwright suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat(app): a wireframe theme switcher, from the linked design system`.

### Task 6: Docs, the example and the guides

**Files:**
- Create: `docs/guides/design-systems.md`, a new guide "Theming wireframes with a design system", listed in `website/astro.config.mjs`'s guides sidebar.
- Modify:
  - an existing example under `examples/`, which links a small committed Airframe-shaped contract so the site and `examples-check` exercise it;
  - `docs/guides/browser.md`, `vscode.md` and `desktop.md`, each gaining a short "Wireframe theme" paragraph that points to the guide;
  - `docs/concepts/screens-and-regions.md`, amending its "structure only" wording for linked projects;
  - `docs/specs/2026-11-29-visual-editing-design.md`, noting that Project 3 is built.

**The guide covers:**
- linking (`design.path`, `contract`, `tokens`), with the roles table;
- what changes and what never does;
- the switcher;
- `starboard render --theme --mode`;
- the three lint rules;
- a note that Starboard reads Airframe's built output and never runs it, so you run `airframe build` and commit its JSON.

- [ ] **Step 1: Write the guide and doc changes.**
- [ ] **Step 2: Run** `make ci` (`examples-check`, the docs tests) and `CI=1 make site` (link and CSP checks). Expected: PASS.
- [ ] **Step 3: Commit** `docs: theming wireframes with an Airframe design system`.

## Left to the builder

- **The switcher's styling and density** within `web/app/src/tokens.css`.
- **The exact clamp ranges and mix percentages**, within ruling 3 and ruling 5's intent. Wireframes must stay recognisably wireframes.
- **Whether `starboard generate` gains `--theme`.** It is not required, and generated wireframes stay neutral by default.
