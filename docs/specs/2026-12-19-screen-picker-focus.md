# New screen pointer focus

Related: #284.

The screen picker must retain its field focus during a pointer press on New
screen, then open the native HTML dialog on release. WebKit can otherwise move
focus to the window container and dismiss the picker before click dispatch.

## Design

Keep the existing button, dialog and focus-return behavior. Use the same
pointer focus policy as the picker options; keyboard Tab and Enter continue to
activate the button normally. This implements the existing chrome-library ruling
and screen-picker flow without changing layout, tokens or component vocabulary.
The tradeoff is that pointer press does not focus this transient action button;
release opens the dialog and focuses its ID field.

## Acceptance

Prove field focus between pointer down/up, dialog opening, Escape focus return,
and subsequent keyboard activation in Chromium and WebKit. Keep the original
empty-registry validation and save case unchanged. Outside dismissal and screen
selection remain covered by the existing picker tests.
