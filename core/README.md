# Starboard core

The public, pure Go API takes project-relative file maps and returns typed values
or file changes without filesystem, network or process access. Import
`github.com/c65llc/starboard/core` from this Go module; the workspace's web/core
package exposes the same operations through a WebAssembly worker.

## New projects

`core.Init([]string{"web", "ios"})` returns canonical starter files using the CLI's
scaffold implementation. An empty platform slice matches init without options.
Errors wrap ErrInitPlatform for invalid names. Callers must choose a safe empty
destination and apply the plan through their own guarded file boundary.

## Development

Run `make ci build wasm web-test` from the repository root. Tests compare core and
the real CLI, and the worker tests compare built WebAssembly outputs with the CLI.
See exported Go documentation for each operation's parameters, results and errors.
