# Library token-link delivery

- **Status:** Live
- **Date:** 2026-12-14
- **Related:** #134

1. Design the selected-widget Library action and its feedback/keyboard behavior.
2. Write failing proxy/message/native tests, then expose existing linkWidget
   through the authoritative VS Code read and exact EditLog write grant.
3. Add the Library action through serialized state and undo history. Cover
   unavailable widgets, pending work, errors, project switches and failed saves.
4. Exercise a real design contract through browser/worker and native VS Code;
   verify token picks, unchanged instances and undo/redo. Record unverified hosts.
5. Run make ci, full web build/tests, applicable browser/native lanes and site;
   publish each layer with exact-head evidence, review and protected merge.
