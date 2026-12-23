---
id: add-activity
title: Add an activity
status: shipped
actors: [traveller]
entry: trip.timeline
---

**Goal:** put something on one day of the trip, at a place.

---

```starboard-flow
@trip.timeline
  #add-activity -> @activity.add

@activity.add
  #place -> @activity.place-search
  #save  -> @trip.timeline

@activity.place-search
  -> @activity.add
```

---

1. Tap @trip.timeline#add-activity.
   - If the traveller cannot edit logistics, the button is hidden.
2. Name it in @activity.add#title.
3. Choose the day in @activity.add#day.
4. Pick a place in @activity.place-search#results.
5. Tap @activity.add#save; the activity appears on @trip.timeline#days.
