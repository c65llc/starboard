# Script coverage verification

Related: #183

The ordering/error regressions initially failed to compile because the preparation
boundary was absent. A first implementation using runtime/coverage.WriteMetaDir
then failed the covered script suite: Go 1.27.4 reports no metadata before the
binary exit hook. The serial real CLI warm-up resolves that initialization limit.

`go test -race -coverprofile=... ./cmd/starboard` passes the complete unchanged
script suite, with 100% command coverage. `make ci` passes, including lint,
architecture tests, race tests, package coverage enforcement, WASM vet/tests,
CLI build, example and documentation checks. All original scripts retain their
stderr assertions, parallelism and shared child counter output. Preparation
failure preserves its cause and prevents scripts from starting.

Not verified locally: Linux and Windows runners (CI will exercise them), browser
or native application behavior, and exhaustive scheduling of Go's internal
metadata writer. No production code, dependency, lockfile or CI config changed.
