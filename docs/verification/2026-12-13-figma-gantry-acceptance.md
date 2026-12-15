# Figma pull to real Gantry fidelity verification

Related: #108. The integration uses the actual Starboard command parser/controller
with the recorded HTTPS API adapter and fixture PNG downloader, then public
commands of a separately prepared real Gantry executable over the same disk files.
It adds no product endpoint override or Go dependency.

The initial test against the existing v0.16.0 consumer failed with no registry
read and zero scanned items. The unchanged test passed against v0.17.0, whose
verified module source is e11de46a667e7e509866f009b49c21a0da6c37ea with checksum
h1:HqTmvgJAbkEe35+z2Ajj5yKrSVFuaTiq9yWaXbCAxSQ=. The test requires one scanned item,
a healthy fidelity self-test and zero findings; it cannot pass on an empty gate.
Changing the PNG yields exactly one named drift with exit 1. Re-pull detects the
changed digest, fetches original bytes again and restores a clean fidelity result.
The versioned registry remains byte-identical throughout consumer/recovery calls.

Run `STARBOARD_GANTRY_ACCEPTANCE_BINARY=/absolute/trusted/gantry make figma-fidelity-test`,
plus `make ci build wasm`. The explicit lane has no test skip, install or live
account requirement. Gantry/Git run as argument arrays with bounded contexts and
isolated Git state; credentials are removed from their environments. Narrow
G703/G204 annotations explain the intentionally operator-supplied test executable,
not an untrusted product input. Tagged lint is required as well as default lint.
All subprocess and pull output is checked for credential/signed-reference leakage.

Record the final tested SHA and complete gate results in the PR before publication.
Not verified: hosted Figma, the production CDN downloader in this cross-tool lane
(it has separate bounded transport regressions), cloud execution of this tagged
lane, or the optional authenticated comps workflow. #108 remains open pending
those separate delivery/review/merge steps.

The current public route49cb437 is inherited by a conflict-free ordinary merge,
with the complete expected tree asserted. It includes the reviewed writer alias
fix, metadata/current public references and accepted selective capture. The real
Gantry consumer's non-empty scan, drift/recovery, original-PNG, registry and
credential-isolation assertions remain unchanged. Pending workflow edits are
preserved separately by exact stash object and a binary patch while this layer
is validated. Source inclusion does not imply acceptance of open parents.

The final candidate also inherits public-route source2503ee0, whose real
symlink regression prevents replacement of a loaded registry's backing file
before provider construction. The sole package README append conflict retains
both readable-identity preflight and real-Gantry instructions. The whole expected
tree is asserted again. Repeat full gates and unchanged real-Gantry/tagged-lint
acceptance on this final candidate; earlier49cb437 evidence is not final proof.
