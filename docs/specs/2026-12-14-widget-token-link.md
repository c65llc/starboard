# Link library widgets to design tokens

- **Status:** Live
- **Date:** 2026-12-14
- **Related:** #134

The Library offers **Link to Tokens** for an owned, unlinked widget whose ID
has declarations in the loaded design contract. Linking uses the existing
core.LinkWidget operation: declared style picks and the widget token ID change,
while instances and unrelated picks remain intact. Linked, undeclared and base
widgets do not offer this action. The normal view-only download path remains
available; the action is disabled while its change is pending.

The action uses the serialized app change queue and existing undo history.
File changes are checked against disk before saving. A project switch discards
late work and late notices. Core errors retain their original actionable cause;
failed writes preserve the existing Save again recovery. Source and thumbnail
state update through the existing model/theme pipeline.

VS Code must support this operation through its fixed core-call allowlist. The
extension reads its authoritative files, ignores the panel snapshot, and grants
only the exact computed files to the existing EditLog. Merely computing a link
writes nothing. Arbitrary, altered and stale writes remain refused. Invalid
argument counts/types are rejected at the message boundary.

Deliver two focused layers: the authoritative VS Code operation, then Library
UI/state/history with real-core linking and browser interaction evidence. Both
layers pass the full gate, current Codex review and protected CI before merge.
This completes only the Link to Tokens item of #134.
