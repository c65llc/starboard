# Starboard's documentation

The pages under `getting-started/`, `agents/`, `concepts/`, `reference/`, `guides/` and
`rules/` are the source of the docs at <https://starboard.uijig.com/>, which
`website/scripts/sync-content.sh` copies into Sagegrouse's `<slug>/index.md`
layout at build time. Read them there.

## Website content

Edit the homepage metadata and intro in
[`website/content/site/landing/index.md`](../website/content/site/landing/index.md).
Blog posts use `website/src/content/docs/blog/<slug>/index.md`. The guides,
rules and reference pages are edited here in `docs/`. Sagegrouse validates
the published front matter before Astro builds or starts the dev server.
Run `pnpm exec sagegrouse check` from `website/` to recheck synced content.

## Starboard's own design reference

Run `make design-check` to check the website and web app's design data.
[Airframe's source tokens](../website/design-system/) generate the landing page's
button dimensions. [Gantry's ledger](design/generated/ledger.md) tracks
the navigation ruling and its test evidence. [Starboard's screen
catalog](flows/generated/screens.md) shows the website and web app
screens, and [the flows](flows/flows/) record their navigation.

## Links between pages are site links

A link from one page to another is written as the site's URL for it,
relative to the page's own URL: `install.md` is served at
`/getting-started/install/`, so it links to the first-project page as
`../first-project/` and to the CLI reference as `../../reference/cli/`.

Those links resolve on the site, and the site build checks every one of them
(`website/scripts/check-links.mjs`). They do not resolve when you read the
Markdown on GitHub, where `../first-project/` names a directory that does not
exist. That is deliberate: one form of link, checked in one place, rather
than `.md` paths the site would have to rewrite. On GitHub, open the page of
the same name in the same section, or use the site.

The project materials in `brand/`, `design/`, `flows/`, `plans/`,
`specs/` and `releasing.md` use ordinary repository paths.

## Pinned extends diagnostics

[Verification](verification/2026-12-19-extends-timeout-diagnostics.md) — Live; hosted timeout investigation remains open.

## Active widget-authoring delivery

| Material | Status |
|---|---|
| [Design](specs/2026-12-11-widget-authoring-design.md) | Live |
| [Plan](plans/2026-12-11-widget-authoring.md) | Live |
| [Geometry verification](verification/2026-12-11-widget-geometry.md) | Live; UI and native acceptance remain open |
| [Malformed-entry spec](specs/2026-12-12-malformed-region-removal.md) | Live |
| [Malformed-entry plan](plans/2026-12-12-malformed-region-removal.md) | Live |
| [Malformed-entry verification](verification/2026-12-12-malformed-region-removal.md) | Live; local gates passed, native consumption remains open |
| [WASM size-fixture verification](verification/2026-12-12-wasm-size-fixture.md) | Live; unchanged budgets and temporary-fixture controls |
| [Screen and widget property coverage spec](specs/2026-12-19-screen-property-coverage.md) | Live; #81 and #96 |
| [Property coverage plan](plans/2026-12-19-screen-property-coverage.md) | Live; model and authoring layers |
| [Property coverage design pass](design/passes/006-screen-property-coverage/pass.md) | Proposed |
| [Property coverage verification](verification/2026-12-19-screen-property-coverage.md) | Live; focused model checks passed |


## Active design-scene delivery

| Material | Status |
|---|---|
| [Scene contract](specs/2026-12-12-design-scene.md) | Live; #106 remains open |
| [Delivery plan](plans/2026-12-12-design-scene.md) | Live; renderer paint foundation first |

## Active design-scene delivery

| Material | Status |
|---|---|
| [Scene contract](specs/2026-12-12-design-scene.md) | Live; #106 remains open |
| [Delivery plan](plans/2026-12-12-design-scene.md) | Live; focused review layers |
| [Geometry and provenance ADR](adr/2026-12-12-neutral-scene-provenance.md) | Live; proposed |

## Penpot compatibility investigation

| Material | Status |
|---|---|
| [Penpot API specification and fixtures](specs/2026-12-12-penpot.md) | Proposed; local 2.20.0 verified, hosted and unattended rendering pending |
| [Penpot plugin contract](specs/2026-12-13-penpot-plugin.md) | Live; #113 delivery in progress |
| [Penpot plugin plan](plans/2026-12-13-penpot-plugin.md) | Live; bounded input, mapping, host, reconciliation and UI |
| [Penpot-managed comps plan](plans/2026-12-19-penpot-comps.md) | Live; #114 source, provider and freshness integration |
| [Penpot board source verification](verification/2026-12-19-penpot-comp-source.md) | Live; offline identity parser verified |
| [Penpot input validation decision](adr/2026-12-13-penpot-scene-validation.md) | Accepted; static schema validation |
| [Penpot input verification](verification/2026-12-13-penpot-scene-input.md) | Live; schema input and resource boundaries locally verified |
| [Penpot layout verification](verification/2026-12-13-penpot-layout.md) | Live; pure renderer geometry and layout consumers verified |

| Figma registry planning documents | Status |
|---|---|
| [Registry plan contract](specs/2026-12-13-figma-comp-registry-plan.md) | Proposed; pure source-preserving edits |
| [Registry implementation plan](plans/2026-12-13-figma-comp-registry-plan.md) | Live; writes remain a separate layer |
| [Registry plan verification](verification/2026-12-13-figma-comp-registry-plan.md) | Focused race suite passes; full gate pending |

## Scene content insets

| Material | Status |
|---|---|
| [Content contract](specs/2026-12-12-scene-content-insets.md) | Live |
| [Delivery plan](plans/2026-12-12-scene-content-insets.md) | Live |
| [Verification](verification/2026-12-12-scene-content-insets.md) | Live; full gates and review pending |

| Figma primary write documents | Status |
|---|---|
| [Write contract](specs/2026-12-13-figma-comp-write.md) | Live; snapshots and exact partial results |
| [Write plan](plans/2026-12-13-figma-comp-write.md) | Live |
| [Write verification](verification/2026-12-13-figma-comp-write.md) | Live; accepted-parent integration requires current gates and review |

## WASM JSON runtime

| Material | Status |
|---|---|
| [Runtime contract](specs/2026-12-12-wasm-json-runtime.md) | Live |
| [Delivery plan](plans/2026-12-12-wasm-json-runtime.md) | Live |
| [Runtime decision](adr/2026-12-12-wasm-json-runtime.md) | Live |
| [Runtime verification](verification/2026-12-12-wasm-json-runtime.md) | Live; integrated worker and CI pending |

## Widget foundation integration

| Material | Status |
|---|---|
| [Project commands and native test bootstrap](verification/2026-12-12-widget-main-integration.md) | Live; combined gates and current-head review required |

| Figma project snapshot documents | Status |
|---|---|
| [Snapshot contract](specs/2026-12-13-figma-comp-snapshot.md) | Proposed; immutable pre-network state |
| [Snapshot plan](plans/2026-12-13-figma-comp-snapshot.md) | Live; writes remain a separate layer |
| [Snapshot verification](verification/2026-12-13-figma-comp-snapshot.md) | Focused race suite passes; full gate pending |

## Shared test-driver completion

| Material | Status |
|---|---|
| [Driver contract](specs/2026-12-12-test-driver-completion.md) | Live |
| [Delivery plan](plans/2026-12-12-test-driver-completion.md) | Live |
| [Verification](verification/2026-12-12-shared-driver-repairs.md) | Live; combined local and CI gates required |

## Parameter scalar preservation

| Material | Status |
|---|---|
| [Source-value contract](specs/2026-12-13-parameter-source-values.md) | Proposed; #143 remains open |
| [Delivery plan](plans/2026-12-13-parameter-source-values.md) | Live; API before editor controls |
| [Source-edit decision](adr/2026-12-13-parameter-source-edits.md) | Proposed; safe source transport |
| [Facade verification](verification/2026-12-13-parameter-source-facade.md) | Live; full gates pending |
| [Source-edit verification](verification/2026-12-13-parameter-source-edits.md) | Live; editor acceptance pending |

| [Parameter source editor](verification/2026-12-13-parameter-source-editor.md) | Live; #143 scalar-preserving structured edits in progress |
| [Parameter drafts](verification/2026-12-13-parameter-drafts.md) | Live; focused model verification, full gates pending |
| [Parameter controls](verification/2026-12-13-parameter-controls.md) | Live; browser/native and shared-editor acceptance pending |


## Themed scene export

| Document | Status |
|---|---|
| [Contract](specs/2026-12-14-scene-theme-export.md) | Live; #107 and #113 input prerequisite |
| [Delivery plan](plans/2026-12-14-scene-theme-export.md) | Live; regression tests first |
| [Verification](verification/2026-12-14-scene-theme-export.md) | Live; Go/web gates pass, review and CI pending |

## CLI scene export

| Material | Status |
|---|---|
| [Export contract](specs/2026-12-12-scene-cli-export.md) | Live |
| [Delivery plan](plans/2026-12-12-scene-cli-export.md) | Live |
| [Verification](verification/2026-12-12-scene-cli-export.md) | Live; full gates and review pending |

## Read-only MCP scenes

| Material | Status |
|---|---|
| [Tool contract](specs/2026-12-12-scene-mcp.md) | Live |
| [Delivery plan](plans/2026-12-12-scene-mcp.md) | Live |
| [Verification](verification/2026-12-12-scene-mcp.md) | Live; full gates and review pending |

## Ordered browser admission

| Material | Status |
|---|---|
| [Contract](specs/2026-12-13-fair-browser-gate.md) | Live; implementation under verification |
| [Delivery](plans/2026-12-13-fair-browser-gate.md) | Live; two-layer stack |
| [Decision](adr/2026-12-13-ordered-browser-admission.md) | Accepted; rollout pending |
| [Verification](verification/2026-12-13-fair-browser-admission.md) | Live; full gates and rollout pending |

## Figma comp sources

| Material | Status |
|---|---|
| [Contract](specs/2026-12-13-figma-comps.md) | Proposed; #108 remains open |
| [Delivery plan](plans/2026-12-13-figma-comps.md) | Live; offline contract first |
| [Metadata decision](adr/2026-12-13-figma-comp-metadata.md) | Proposed |
| [Contract verification](verification/2026-12-13-figma-comp-contract.md) | Live; repaired contract full gates pass, parent integration Go gate passes |
| [Offline validation verification](verification/2026-12-13-figma-comp-validation.md) | Live; full local gates pass, review pending |
| [Metadata transport contract](specs/2026-12-13-figma-metadata-client.md) | Proposed; bounded HTTP client |
| [Metadata transport plan](plans/2026-12-13-figma-metadata-client.md) | Live |
| [Metadata transport verification](verification/2026-12-13-figma-metadata-client.md) | Live; full local gate passes, review pending |
| [Frame geometry contract](specs/2026-12-13-figma-frame-geometry.md) | Proposed; version-pinned batches |
| [Frame geometry plan](plans/2026-12-13-figma-frame-geometry.md) | Live |
| [Frame geometry verification](verification/2026-12-13-figma-frame-geometry.md) | Live; full local gates pass, review pending |

| Figma image export documents | Status |
|---|---|
| [Image export contract](specs/2026-12-13-figma-image-export.md) | Proposed; batched opaque references |
| [Image export plan](plans/2026-12-13-figma-image-export.md) | Live |
| [Image export verification](verification/2026-12-13-figma-image-export.md) | Live; full local gates pass, review pending |

| Figma PNG download documents | Status |
|---|---|
| [PNG download contract](specs/2026-12-13-figma-png-download.md) | Proposed; public-network-only requests |
| [PNG download plan](plans/2026-12-13-figma-png-download.md) | Live |
| [PNG download verification](verification/2026-12-13-figma-png-download.md) | Live; full local gates pass, review pending |

| Figma scale documents | Status |
|---|---|
| [Scale decision](adr/2026-12-13-figma-comp-scale.md) | Proposed; preserve provider bytes |
| [Scale contract](specs/2026-12-13-figma-comp-scale.md) | Proposed; pure file-wide sizing |
| [Scale plan](plans/2026-12-13-figma-comp-scale.md) | Live |
| [Scale verification](verification/2026-12-13-figma-comp-scale.md) | Live; pure consumer tests pass |

| Figma batch planning documents | Status |
|---|---|
| [Batch contract](specs/2026-12-13-figma-comp-batches.md) | Proposed; complete preflight |
| [Batch plan](plans/2026-12-13-figma-comp-batches.md) | Live |
| [Batch verification](verification/2026-12-13-figma-comp-batches.md) | Live; pure consumer tests pass |
| [Cache identity decision](adr/2026-12-13-figma-comp-cache.md) | Proposed; derived fingerprints only |

| Figma use-case documents | Status |
|---|---|
| [Fetch/check contract](specs/2026-12-13-figma-comp-fetch.md) | Proposed; metadata and staged pulls |
| [Fetch/check plan](plans/2026-12-13-figma-comp-fetch.md) | Live; check then pull review layers |
| [Check verification](verification/2026-12-13-figma-comp-check.md) | Live; separated source pending full gate |
| [Comp PNG provider contracts](verification/2026-12-13-figma-comp-pull.md) | Live; contracts compiled, orchestration follows |
| [Comp PNG staging](verification/2026-12-13-figma-comp-staging.md) | Live; pinned batches and shared-cache regression verified, full gate before publication |

| Figma resolution documents | Status |
|---|---|
| [Resolution contract](specs/2026-12-13-figma-comp-resolution.md) | Proposed; check actual decoded pixels |
| [Resolution plan](plans/2026-12-13-figma-comp-resolution.md) | Live |
| [Resolution verification](verification/2026-12-13-figma-comp-resolution.md) | Live; real PNG consumer regressions pass |

| Figma provider documents | Status |
|---|---|
| [Provider contract](specs/2026-12-13-figma-comp-provider.md) | Proposed; environment boundary only |
| [Provider plan](plans/2026-12-13-figma-comp-provider.md) | Live |
| [Provider verification](verification/2026-12-13-figma-comp-provider.md) | Live; recorded HTTP consumers and full local build gate pass |

| CLI coverage preparation documents | Status |
|---|---|
| [Coverage contract](specs/2026-12-13-script-coverage.md) | Live |
| [Coverage plan](plans/2026-12-13-script-coverage.md) | Implemented; review pending |
| [Coverage verification](verification/2026-12-13-script-coverage.md) | Full local gate passes |

| Figma derived cache documents | Status |
|---|---|
| [Cache store contract](specs/2026-12-13-figma-comp-cache-store.md) | Proposed; fingerprint-only derived state |
| [Cache store plan](plans/2026-12-13-figma-comp-cache-store.md) | Live |
| [Cache store verification](verification/2026-12-13-figma-comp-cache-store.md) | Focused race suite passes; full gate pending |


| Figma metadata CLI documents | Status |
|---|---|
| [Check CLI contract](specs/2026-12-13-figma-comp-cli-check.md) | Proposed; metadata only |
| [Check CLI plan](plans/2026-12-13-figma-comp-cli-check.md) | Live; pull remains a separate layer |
| [Check CLI verification](verification/2026-12-13-figma-comp-cli-check.md) | Live; integrated source requires current gates and review |

| Figma pull orchestration documents | Status |
|---|---|
| [Pull contract](specs/2026-12-13-figma-comp-cli-pull.md) | Proposed; #108 remains open |
| [Pull plan](plans/2026-12-13-figma-comp-cli-pull.md) | Live; controller and CLI are separate review layers |
| [Pull verification](verification/2026-12-13-figma-comp-cli-pull.md) | Live; controller race tests pass, full gate pending |

| Figma pull CLI documents | Status |
|---|---|
| [Pull CLI verification](verification/2026-12-13-figma-comp-cli-route.md) | Live; command/reference regressions pass, full gate pending |

| Figma/Gantry acceptance documents | Status |
|---|---|
| [Consumer contract](specs/2026-12-13-figma-gantry-acceptance.md) | Live; fixture PNG through actual fidelity CLI |
| [Consumer plan](plans/2026-12-13-figma-gantry-acceptance.md) | Live |
| [Consumer verification](verification/2026-12-13-figma-gantry-acceptance.md) | Real v0.17.0 consumer passes; final gates pending |

## Optional Figma comp workflow

| Material | Status |
|---|---|
| [Spec](specs/2026-12-13-figma-comp-workflow.md) | Live; #108 |
| [Plan](plans/2026-12-13-figma-comp-workflow.md) | Live; policy first, workflow wiring follows |
| [Policy verification](verification/2026-12-13-figma-comp-workflow-policy.md) | Live; local policy tests pass |
| [Workflow index ADR](adr/2026-12-13-comp-workflow-index.md) | Live; accepted |
| [Workflow verification](verification/2026-12-13-figma-comp-workflow.md) | Live; integrated source requires current gates and review |
## Reusable widget lifecycle

| Material | Status |
|---|---|
| [Contract](specs/2026-12-13-widget-lifecycle.md) | Live; proposed |
| [Delivery](plans/2026-12-13-widget-lifecycle.md) | Live; native preview, creation, then safe removal |
| [Decision](adr/2026-12-13-readonly-widget-preview.md) | Proposed |
| [Verification](verification/2026-12-13-widget-lifecycle.md) | Live; reproduced, implementation pending |

## App command parity

| Material | Status |
|---|---|
| [SVG export spec](specs/2026-12-13-app-wireframe-export.md) | Live; #134 |
| [SVG export plan](plans/2026-12-13-app-wireframe-export.md) | Live; browser/native save and menu locally verified; VS Code follows |
| [SVG render verification](verification/2026-12-13-app-wireframe-export.md) | Live; canonical renderer boundary verified |
| [Native SVG save ADR](adr/2026-12-13-native-svg-export.md) | Live; dialog-selected destination |
| [Native SVG save verification](verification/2026-12-13-native-svg-export.md) | Live; headless boundary checks, dialog acceptance remains |
| [SVG request controller verification](verification/2026-12-13-svg-export-controller.md) | Live; current-view and stale-response guards locally verified |
| [SVG menu binding verification](verification/2026-12-13-svg-export-menu.md) | Live; binding and rendered acceptance locally verified |
| [SVG rendered acceptance](verification/2026-12-13-svg-export-rendered.md) | Live; all 15 browser cases locally pass |
| [Browser SVG save verification](verification/2026-12-13-browser-svg-save.md) | Live; boundary tests, rendered acceptance remains |
| [VS Code SVG authorization](verification/2026-12-13-vscode-svg-authorization.md) | Live; fingerprint guard locally verified, save adapters follow |
| [VS Code SVG protocol](verification/2026-12-13-vscode-svg-protocol.md) | Live; guarded messages locally verified, backend save follows |
| [VS Code SVG save decision](adr/2026-12-13-vscode-svg-save.md) | Live; editor filesystem and destination ownership |
| [VS Code SVG save boundary](verification/2026-12-13-vscode-svg-dialog.md) | Live; headless boundary verified, real editor acceptance follows |
| [Live VS Code SVG bridge](verification/2026-12-13-vscode-svg-panel.md) | Live; native IPC/files/buffers verified, full final gates before publication |

| [Editor SVG menu design](design/passes/002-editor-svg-export/pass.md) | Live; editor-specific entry and keyboard behavior |
| [Editor SVG menu acceptance](verification/2026-12-13-vscode-svg-menu.md) | Live; actual native menu click and exact saved bytes verified |

## Active selective capture delivery

| Material | Status |
|---|---|
| [Capture spec](specs/2026-12-14-local-comp-capture.md) | Live; #108 |
| [Capture plan](plans/2026-12-14-local-comp-capture.md) | Live |
| [Capture verification](verification/2026-12-14-local-comp-capture.md) | Live; hosted workflow remains unverified |

## Desktop project commands

| Material | Status |
|---|---|
| [Spec](specs/2026-12-15-desktop-project-commands.md) | Live; #134 |
| [Plan](plans/2026-12-15-desktop-project-commands.md) | Live; runner, native boundary, controller, UI |
| [Design](design/passes/005-project-commands/pass.md) | Live; Capture, Base, Skills |
| [Runner verification](verification/2026-12-15-desktop-project-runner.md) | Live; native/UI acceptance follows |
| [Native verification](verification/2026-12-15-desktop-project-native.md) | Live; authorization/jobs, frontend acceptance follows |
| [Host verification](verification/2026-12-15-desktop-project-host.md) | Live; typed root-bound IPC, application/UI acceptance follows |
| [UI verification](verification/2026-12-15-desktop-project-ui.md) | Live; Capture, Base and Skills dialogs |
| [Command execution ADR](adr/2026-12-15-desktop-project-commands.md) | Live; fixed bundled CLI actions |
| [Application verification](verification/2026-12-15-desktop-project-application.md) | Live; queued writes, previews and session ownership |



## Active widget token-link delivery

| Material | Status |
|---|---|
| [Widget token-link spec](specs/2026-12-14-widget-token-link.md) | Live; #134 |
| [Widget token-link plan](plans/2026-12-14-widget-token-link.md) | Live; host then Library layers |
| [Widget token-link design](design/passes/003-widget-token-link/pass.md) | Live; selected-widget action |
| [Widget token-link host verification](verification/2026-12-14-widget-link-host.md) | Live; exact-head final gate evidence in PR |
| [Widget token-link Library verification](verification/2026-12-14-widget-link-library.md) | Live; browser/state evidence, native button click remains unverified |

## App New Project command

| Material | Status |
|---|---|
| [Spec](specs/2026-12-15-app-new-project.md) | Live; #134 |
| [Plan](plans/2026-12-15-app-new-project.md) | Live; core, hosts, UI |
| [Design](design/passes/004-new-project/pass.md) | Live; empty-folder creation |
| [Core verification](verification/2026-12-15-app-new-project-core.md) | Live; host/UI acceptance follows |
| [Initialization ADR](adr/2026-12-15-project-initialization.md) | Live; pure plan and guarded creation |
| [Browser verification](verification/2026-12-15-app-new-project-browser.md) | Live; host boundary, UI acceptance follows |
| [Native verification](verification/2026-12-15-app-new-project-native.md) | Live; IPC and create-new writes, UI acceptance follows |
| [Lifecycle verification](verification/2026-12-15-app-new-project-lifecycle.md) | Live; session ownership, UI acceptance follows |
| [UI verification](verification/2026-12-15-app-new-project-ui.md) | Live; actual rendered creation and responsive QA |

## Desktop redesign

| Document | Status |
| --- | --- |
| [Suite redesign specification](specs/2026-12-16-desktop-redesign.md) | Live |
| [Implementation plan](plans/2026-12-16-desktop-redesign.md) | Live |
| [Mac workspace verification](verification/2026-12-16-desktop-shell.md) | Live |
| [Desktop Screen Studio verification](verification/2026-12-16-desktop-screen-studio.md) | Live |
| [Same-project links verification](verification/2026-12-16-project-links.md) | Live |

## Motion, interactions and Play

| Document | Status |
| --- | --- |
| [Specification](specs/2026-12-17-motion-and-play.md) | Live; #267 in progress |
| [Screen states verification](verification/2026-12-17-screen-states.md) | Live; app UI follows |
| [Interactions verification](verification/2026-12-17-interactions.md) | Live; Play follows |
| [Interaction rules verification](verification/2026-12-17-interaction-rules.md) | Live |
| [Transitions verification](verification/2026-12-17-transitions.md) | Live |
| [State references verification](verification/2026-12-17-state-refs.md) | Live |
| [State wireframes verification](verification/2026-12-17-state-wireframes.md) | Live |
| [State picker verification](verification/2026-12-17-state-picker.md) | Live |
| [Play motion verification](verification/2026-12-17-play-motion.md) | Live |
| [Play verification](verification/2026-12-17-play.md) | Live |

## New screen pointer focus

| Document | Status |
| --- | --- |
| [Specification](specs/2026-12-19-screen-picker-focus.md) | Live; #284 |
| [Plan](plans/2026-12-19-screen-picker-focus.md) | Live; regression first |
| [Verification](verification/2026-12-19-screen-picker-focus.md) | Live; local gates passed, packaged UI remains open |


## Storybook links

| Document | Status |
| --- | --- |
| [Storybook link spec](specs/2026-12-19-storybook-links.md) | Live; #118 |
| [Storybook link plan](plans/2026-12-19-storybook-links.md) | Live; resolver and presentation pending |
| [Storybook link model verification](verification/2026-12-19-storybook-link-model.md) | Live; registry and core source round trip verified |

## Flow editor

| Document | Status |
| --- | --- |
| [Flow editor and flow sections](specs/2026-12-23-flow-editor.md) | Live |
| [Give flows their own path language](adr/2026-12-23-flow-path-language.md) | Live |
