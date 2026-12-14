# Derived comp cache store plan

Related: #108

1. Write consumer regressions for record/reuse, semantic and PNG invalidation,
   malformed/oversized state, missing files and original failure causes.
2. Add bounded filesystem reads, fingerprint-only versioned encoding, validated
   PNG dimensions and an atomic derived-cache write through the existing port.
3. Verify race coverage and lint, then inherit the tested CLI harness fix before
   full gates. Keep primary project writes outside this store.
