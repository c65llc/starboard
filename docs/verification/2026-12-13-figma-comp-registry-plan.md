# Comp registry planning verification

Related: #108

The consumer tests initially failed because Plan was absent. Real-source tests
now pass with race detection and 100% package statement coverage; Go lint reports
zero issues. They verify literal dotted form-factor keys, exact large string
versions, comments inside and outside comp metadata, mixed legacy paths, no
filesystem mutation, independent staged byte copies and repeatable planning.

Tests reject unknown/changed/duplicate targets, empty version or PNG, inconsistent
versions in one provider file, conflicting bytes for a shared output, malformed or
empty sources and unprepared transactions. Consistent shared targets and missing
recorded versions work. Error formatting remains actionable; YAML/core failures
preserve their original causes. A further failing-first test proved that an invalid
numeric captured version could be silently replaced; the planner now rejects it.

Not verified: project writes, atomic filesystem operations, write failure ordering,
CLI/workflow integration, live accounts or pull-to-Gantry acceptance. The full local gate passes on the publishable source; PR evidence records the
exact tested SHA and command. No OS locking guarantee is claimed.
