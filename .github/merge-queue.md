# Protected merge queue

Pull requests targeting `main` merge through GitHub's native queue. The queue
uses squash merges, tests every entry, builds up to three entries concurrently,
and merges one PR at a time. Required checks have a 90-minute timeout.

After reviewing a PR and resolving its findings, request a queued merge:

```sh
gh pr merge NUMBER --auto --match-head-commit HEAD_SHA
```

GitHub controls the merge method. The original PR's `CI Gate` requires a clean
automated review of its current head. The queue then tests a combined commit
containing the latest `main` and earlier queued changes. It does not request an
invented review of that synthetic commit.

A behind branch can enter the queue once its admission checks pass. Update a
branch when conflicts or a failed combined build need a code repair. Changing
a queued PR requires fresh checks and review. Fix failed checks before requesting
entry again; never bypass the queue or its checks.

Watch entries at <https://github.com/c65llc/starboard/queue/main>. The rollout and
its first real queued merge are tracked in #178.

## Native stacks and retargeting

For a native stack, audit every selected layer's current head, clean automated
review, resolved threads and all latest workflow jobs, then use
`gh stack merge --squash --yes HIGHEST_REVIEWED_PR`. Admission is a queue request;
verify a live entry/group and later the actual `MERGED` state.

After a lower PR merges, inspect each dependent's base and queue entry again.
An entry can disappear when GitHub retargets the dependent to `main`. First check
whether the PR merged; if it remains open with no entry, re-audit its unchanged
head and re-admit it. A running group or an inconclusive observation calls for
continued observation, rather than a new admission request.

For example, replace NUMBER to inspect the authoritative entry:

```sh
gh api graphql -F number=NUMBER -f query='query($number: Int!) { repository(owner:"c65llc",name:"starboard") { pullRequest(number:$number) { state baseRefName headRefOid mergeQueueEntry { id position state } } } }'
```

Retargeting after a squash merge can also expose real history conflicts. Append
an integration of accepted `main`, resolve the conflicts without discarding new
work, and run the full gate. When claiming identical content, verify the complete
tree with `git diff --exit-code PRIOR_HEAD HEAD`; narrow checks prove only their
stated scope. A new commit SHA requires fresh exact-head review and latest CI,
even if the complete tree is identical. Check every selected layer's mergeability
before another batch admission; an unknown state needs another observation.

The recorded recovery and its limits are in the
[verification note](../docs/verification/2026-12-13-queue-retarget.md), tracked by #192.
