---
id: join-a-trip
title: Join a trip
status: shipped
actors: [traveller]
entry: home.trips
---

**Goal:** join a trip someone else planned, with the code they shared.

---

```starboard-flow
@home.trips
  #join -> @sharing.join

@sharing.join
  #join   -> @trip.timeline
  #cancel -> @home.trips
          -> "Code not found"

"Code not found"
  -> @sharing.join
```

---

1. Tap @home.trips#join.
2. Type the code in @sharing.join#code.
3. Tap @sharing.join#join.
   - If no trip has that code, @sharing.join stays open and says so.
4. The trip's @trip.timeline opens, and the trip is now in @home.trips#trips.
