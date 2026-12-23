---
id: look-around-a-trip
title: Look around a trip
status: shipped
actors: [traveller]
entry: home.trips
---

**Goal:** see what is planned, day by day and on the map, without changing
anything.

## Platform adaptations

- **web-wide:** the tabs are a sidebar, and @trip.timeline#day-map shows the
  day's places beside the timeline.

---

```starboard-flow
@home.trips
  #trips -> @trip.timeline

@trip.timeline
  #day-heading -> @trip.day
  #tabs        -> @trip.map
  #info        -> @trip.info

@trip.day
  #activities -> @activity.detail
```

---

1. Tap a trip in @home.trips#trips.
2. On @trip.timeline, tap @trip.timeline#day-heading to see the whole day on
   @trip.day.
3. Tap an activity in @trip.day#activities to open @activity.detail.
4. Back on the timeline, switch to @trip.map from @trip.timeline#tabs.
5. Tap @trip.timeline#info for the dates and places on @trip.info.
   - Once the trip is over, @trip.info#ended says so.
