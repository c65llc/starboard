# Comp synchronization use cases

This application package depends only on pure comp planning and the standard
library. Supply a VersionReader to Service.Check to validate a selection and read
metadata once per file. It reports changed/unpulled versions and never requests
geometry or images or writes files. Providers must redact credentials in errors;
OperationError preserves their causes and supplies an actionable next step.

No extra installation or configuration is needed beyond the Go module. Run
`go test -race ./internal/compsync` from the repository root. Pull staging and
cache-aware image orchestration follow in a separate focused layer.

PNG pull provider contracts are FrameReader (version-pinned geometry),
ImageRenderer (validated version/scale-pinned PNG bytes) and optional ReuseChecker
(verified primary-output identity/dimensions/digest). Change/Result describe owned
staged buffers and retained warnings. The orchestration and its consumer cases
follow in a focused dependent layer; these contracts alone perform no pulls or IO.
