# Screen and widget property coverage verification

- **Related:** #81, #96
- **Status:** Authored model and inspector layers

The canonical schema includes formFactors on screens, and in, on and transition
on applicable regions and navigation items. Source inspection found these
fields missing from the structured inspector or copied layout serialization.
The core regressions first failed on the missing authored-instance API. They
now verify that the computed form-factor set is separate from explicit screen
selection, a widget's effective status, width and interactions stay available,
instance-only state and action overrides remain separate, and freeform instance
positions retain their exact pixels. Existing widget, state and transition
core tests and registry widget tests pass. The full local gate, new inspector
controls, browser round trip and current Corten-source check remain pending.

The inspector and layout-copy regression suite first reproduced three gaps: an
inherited capability displayed as an editable instance value, no authored
form-factor list, and motion/position fields dropped or inherited width/status
pinned when copying layouts. A separate regression showed that a freeform
position could not be removed. With the shared model and inspector fixes, all
52 focused inspector and layout tests pass, including widget-definition motion
fields and the screen-only state control boundary. The complete workspace lint
and TypeScript checks pass, with the core parity fixture updated to cover the
optional authored instance fields. The actual browser and Corten-source checks
are still pending.

The new browser scenario first encountered a saved interaction represented with
quoted YAML keys. Its oracle now recognizes both valid spellings. The subsequent
run completed the authoring/reopen steps but axe reported a 17.9 px region
properties disclosure target in both Chromium and WebKit. Setting the disclosure
minimum target to 24 px resolved that finding without changing the axe checks.
The six final targeted browser cases passed in 12 seconds, including both engines
on the existing outliner fixture, the new desktop/phone/tablet motion and variant
scenario, and the actual Corten project.

The disposable Corten check read checkout
`eee08da0a7ce35e1e3f32f14227cff9ab82b429a` (`starboard.yaml`, the registry and
flow files). It opened the actual outline-row definition, edited disclosure's
interaction, saved and reopened, explicitly selected desktop/phone/tablet,
created a phone override and restored the shared layout. The copied layout kept
the widget reference without repeating the definition interaction. Opening the
saved project again retained the three form factors, the shared widget reference
and the authored interaction. All unrelated files stayed byte-identical in memory,
all original Corten files stayed byte-identical on disk, and the displayed views
passed axe/CSP checks with zero page errors in both engines. Native runtime
propagation of this additional design metadata remains unverified in Corten.
