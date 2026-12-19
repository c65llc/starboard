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
