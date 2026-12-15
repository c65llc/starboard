# Optional Figma comp workflow plan

- **Status:** Live
- **Date:** 2026-12-13
- **Related:** #108

1. Add failing policy tests using actual Git raw/numstat NUL output, hostile
   paths/modes and literal external PNGs. Implement the minimal Node stdlib policy.
2. Wire the separate secret-scoped pull and scratch-index validation into comps;
   verify the privileged helper's pinned digest before execution. Use an explicit
   lease against the original SHA, retain the patch artifact and CI dispatch.
3. Exercise the workflow shell against isolated Git fixtures, including concurrent
   branch movement. Run the full local gate/build and matching workflow tests.
4. Publish focused layers, receive current-head Codex review, complete all CI,
   then use the required merge queue. Record hosted/account checks not performed.

6. Capture the authored branch-coverage failure, add real Git refusal/empty-patch
   and no-token capture consumers, and enforce95% on both helper sources in the
   shared local/CI command before the final workflow layer enters review.

- Reproduce the default-capture refusal with the actual CLI and workflow shell,
  then use provider-preserving local capture. Verify token-free capture and one
  optional pull, unchanged provider bytes/metadata and a refreshed local PNG.

- Reproduce matching-digest runner redirection through the actual write shell,
  plus policy and directory symlinks. Require refusal before unverified imports
  or scratch-index creation, then retain every normal write/lease regression.
