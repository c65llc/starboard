# Comp synchronization use cases

This application package depends only on pure comp planning and the standard
library. Supply a VersionReader to Service.Check to validate a selection and read
metadata once per file. It reports changed/unpulled versions and never requests
geometry or images or writes files. Providers must redact credentials in errors;
OperationError preserves their causes and supplies an actionable next step.

No extra installation or configuration is needed beyond the Go module. Run
`go test -race ./internal/compsync` from the repository root.

For `Service.Pull`, also supply FrameReader and ImageRenderer; a nil Reuse is a
cold cache. Pull validates every target first, pins geometry and image batches to
the file metadata version and returns staged changes with independent PNG bytes.
Reusable targets require the recorded version plus a verified source/dimension/
PNG-digest match. Cache failures remain warnings with original causes and fetch
fresh images. Any provider failure discards staged changes. The caller must
recheck source/output snapshots before applying results; this layer writes nothing.

ImageRenderer returns RenderedPNG values with actual decoded pixel dimensions.
Pull checks those dimensions against every target, including targets sharing a
frame, before staging anything. Insufficient resolution fails the entire result;
bytes with adequate resolution remain unchanged. The infrastructure adapter owns
PNG decoding and must never substitute requested dimensions for actual dimensions.

When a cache miss rewrites a shared PNG slot, every selected target using that
case-equivalent path participates in rendering/scale planning, including prior
cache hits. Unrelated verified outputs remain reused. This prevents a smaller
miss from replacing an image still needed by a larger cached target.
