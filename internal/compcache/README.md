# Derived Figma comp cache

`Store` implements the comp synchronization reuse port over a confined `fs.FS`.
It verifies current committed PNG bytes against a fingerprint of canonical source,
remote version, destination and configured dimensions. No network requests or
primary project writes occur here. The package has no external dependencies.

Create `compcache.Store{Files: projectFS}` and provide it as `compsync.Service.Reuse`.
After successfully writing PNGs and registry versions, call `Record` with the same
project's atomic writer and the committed targets/versions. Treat errors as visible
warnings with their original cause; they must never roll back a primary write.
The ignored `.starboard/figma-comps.json` is disposable and contains only versioned
fingerprints. Missing cache or PNG means no reuse. Read/format/limit failures are
`CacheError` values wrapping the original cause when one exists.

Run `go test -race -cover ./internal/compcache` from the repository root. Tests
use in-memory project files, valid fixture PNGs and injected boundary failures.
