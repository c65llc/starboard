# Fair browser gate delivery

1. Reproduce overtaking with real coordinator processes and a controlled delay in
   an older contender's bind attempt. Keep all existing process tests unchanged.
2. Add ordered registrations with live-owner validation and explicit cleanup;
   preserve the existing resource-port and inherited-owner protocols.
3. Verify cancellation/dead-waiter and mixed-version behavior, full local gates
   and current-head CI. Synchronize shared sources in Airframe and Gantry.
4. Record exact tested source identities and remaining platform limits.

Deliver as a two-layer stack in this worktree: (1) the queue API, lifecycle tests
and coordination decision; (2) gate admission plus the real overtaking regression
and operator guidance. Each layer builds and passes its own full gate. The top
layer owns issue completion; the first layer leaves active admission unchanged.

The integration also isolates inherited-peer resets and closes owned idle
resource connections on release. The user approved adding the same lifecycle/
coverage command to existing OS jobs and a matching local Make target.
