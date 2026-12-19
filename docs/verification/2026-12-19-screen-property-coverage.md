# Screen and widget property coverage verification

- **Related:** #81, #96
- **Status:** Authored model layer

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
