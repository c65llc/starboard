---
id: add-activity
title: Add an activity
status: proposed
actors: [traveler]
entry: trip.timeline
platforms: [ios]
---

# Add an activity

---

```starboard-flow
@trip.timeline
  #add-activity -> @activity.editor

@activity.editor
  #save -> @trip.timeline
```

---

1. On @trip.timeline, tap @trip.timeline#add-activity.
2. Fill in @activity.editor#name and tap @activity.editor#save.
