# Local browser resources

- **Status:** Active
- **Related:** #139

Independent local gates can compete for CPU and browser processes even when they
use different preview ports. One cooperative machine-wide resource must cover
the full web, website and VS Code integration gates across checkouts. Waiting
must identify the occupied resource, preserve command arguments and exit status,
and never stop another gate. Tests, budgets, timeouts and coverage remain intact.

Use Node's standard library and a loopback TCP listener as the lease: the OS
releases it when its owner exits, with no stale file to delete or PID to steal.
All cooperating UIJig commands use port 43897; an explicit shared port override
supports isolated coordinator tests. The coordinator and its tests are vendored byte-identically in Starboard,
Gantry and Airframe under the existing shared-shell hash manifest. Their public
Make and package test commands enter the same lease by default. Nested gates inherit ownership; unrelated shells
do not. This is cooperation, not protection against unwrapped commands or SIGKILL
or machine failure leaving orphaned browser processes.

No dependency is added. A filesystem sentinel requires unsafe stale-lock
reclamation; flock is not available on every supported development platform.
CI keeps its existing jobs and test selection, and exercises the coordinator's
regression tests through the web workspace test command.
