---
title: "travel-app"
description: "The travel-app example project: its app map, flows and screen wireframes, as Starboard generates them."
---

# travel-app

An invented trip-planning app for iOS, Android and the web: 21 screens in six areas (`auth`, `home`, `trip`, `activity`, `sharing`, `settings`) and eight flows.

Everything on this page is Starboard's own output for [examples/travel-app](https://github.com/c65llc/starboard/tree/main/examples/travel-app): `starboard generate` drew the wireframes and wrote the screen catalog, and the diagrams are the project's Mermaid sources, drawn. The wireframes are grey boxes by design: they show each screen's regions and their order, not a visual design.

## App map

Every screen, grouped by area, with the links between them (from `generated/app-map.md`). The screen catalog below lists each screen's links in words.

[![The travel-app app map: every screen grouped by area, with the links between them](/examples/travel-app/app-map.svg)](/examples/travel-app/app-map.svg)

## Flows

<h3 id="flow-add-activity">Add an activity</h3>

`add-activity` · status: shipped · starts at `trip.timeline`

**Goal:** put something on one day of the trip, at a place.

![Diagram of the flow “Add an activity”; its steps are listed below it](/examples/travel-app/flows/add-activity.svg)

#### Steps

1. Tap `@trip.timeline#add-activity`.
   - If the traveller cannot edit logistics, the button is hidden.
2. Name it in `@activity.add#title`.
3. Choose the day in `@activity.add#day`.
4. Pick a place in `@activity.place-search#results`.
5. Tap `@activity.add#save`; the activity appears on `@trip.timeline#days`.

[The flow's source](https://github.com/c65llc/starboard/blob/main/examples/travel-app/docs/flows/flows/add-activity.md)

<h3 id="flow-answer-the-inbox">Answer the inbox</h3>

`answer-the-inbox` · status: shipped · starts at `trip.timeline`

**Goal:** say whether you are going to the activities you were invited to,
and bring someone else along.

![Diagram of the flow “Answer the inbox”; its steps are listed below it](/examples/travel-app/flows/answer-the-inbox.svg)

#### Steps

1. Open `@trip.inbox` from `@trip.timeline#tabs`.
2. Tap an invitation in `@trip.inbox#invitations` to open `@activity.detail`.
3. Answer in `@activity.detail#answer`; the invitation leaves the inbox.
4. To bring someone along, tap `@activity.detail#invite`.
5. Pick travellers in `@activity.invite#travellers` and tap
   `@activity.invite#send`; they show in `@activity.detail#going` as invited.

[The flow's source](https://github.com/c65llc/starboard/blob/main/examples/travel-app/docs/flows/flows/answer-the-inbox.md)

<h3 id="flow-invite-a-traveller">Invite a traveller</h3>

`invite-a-traveller` · status: proposed · starts at `trip.info`

**Goal:** bring someone onto the trip by email, with the role they need.

![Diagram of the flow “Invite a traveller”; its steps are listed below it](/examples/travel-app/flows/invite-a-traveller.svg)

#### Steps

1. Tap `@trip.info#people` to open `@sharing.roster`.
2. Tap `@sharing.roster#invite`.
   - Without the manageMembers capability, the button is hidden.
3. Type their address in `@sharing.invite#email`.
4. Choose what they may do in `@sharing.invite#role`.
5. Tap `@sharing.invite#send`; they appear in `@sharing.roster#people` as
   invited.

#### Platform adaptations

- **android:** `@sharing.invite` is proposed; until it ships, organizers on
  Android share the join code from `@trip.info#join-code` instead.

[The flow's source](https://github.com/c65llc/starboard/blob/main/examples/travel-app/docs/flows/flows/invite-a-traveller.md)

<h3 id="flow-join-a-trip">Join a trip</h3>

`join-a-trip` · status: shipped · starts at `home.trips`

**Goal:** join a trip someone else planned, with the code they shared.

![Diagram of the flow “Join a trip”; its steps are listed below it](/examples/travel-app/flows/join-a-trip.svg)

#### Steps

1. Tap `@home.trips#join`.
2. Type the code in `@sharing.join#code`.
3. Tap `@sharing.join#join`.
   - If no trip has that code, `@sharing.join` stays open and says so.
4. The trip's `@trip.timeline` opens, and the trip is now in `@home.trips#trips`.

[The flow's source](https://github.com/c65llc/starboard/blob/main/examples/travel-app/docs/flows/flows/join-a-trip.md)

<h3 id="flow-look-around-a-trip">Look around a trip</h3>

`look-around-a-trip` · status: shipped · starts at `home.trips`

**Goal:** see what is planned, day by day and on the map, without changing
anything.

![Diagram of the flow “Look around a trip”; its steps are listed below it](/examples/travel-app/flows/look-around-a-trip.svg)

#### Steps

1. Tap a trip in `@home.trips#trips`.
2. On `@trip.timeline`, tap `@trip.timeline#day-heading` to see the whole day on
   `@trip.day`.
3. Tap an activity in `@trip.day#activities` to open `@activity.detail`.
4. Back on the timeline, switch to `@trip.map` from `@trip.timeline#tabs`.
5. Tap `@trip.timeline#info` for the dates and places on `@trip.info`.
   - Once the trip is over, `@trip.info#ended` says so.

#### Platform adaptations

- **web-wide:** the tabs are a sidebar, and `@trip.timeline#day-map` shows the
  day's places beside the timeline.

[The flow's source](https://github.com/c65llc/starboard/blob/main/examples/travel-app/docs/flows/flows/look-around-a-trip.md)

<h3 id="flow-pack-for-a-trip">Pack for a trip</h3>

`pack-for-a-trip` · status: proposed · starts at `trip.checklist`

**Goal:** agree who brings what, so nothing is packed twice or forgotten.

![Diagram of the flow “Pack for a trip”; its steps are listed below it](/examples/travel-app/flows/pack-for-a-trip.svg)

#### Steps

1. Open `@trip.checklist` from `@trip.timeline#tabs`.
2. Tap `@trip.checklist#packing`.
3. Add what to bring with `@trip.packing#add-item`.
4. Each entry in `@trip.packing#items` says who packs it; tick it off once it
   is in a bag.

[The flow's source](https://github.com/c65llc/starboard/blob/main/examples/travel-app/docs/flows/flows/pack-for-a-trip.md)

<h3 id="flow-plan-a-trip">Plan a trip</h3>

`plan-a-trip` · status: shipped · starts at `home.trips`

**Goal:** start a new trip and land on its timeline, ready for activities.

![Diagram of the flow “Plan a trip”; its steps are listed below it](/examples/travel-app/flows/plan-a-trip.svg)

#### Steps

1. Tap `@home.trips#new-trip`.
2. Name the trip in `@home.new-trip#name`.
3. Choose the dates in `@home.new-trip#dates` and the place in
   `@home.new-trip#where`.
4. Tap `@home.new-trip#create` to open `@trip.timeline`, empty until the first
   activity is added.

[The flow's source](https://github.com/c65llc/starboard/blob/main/examples/travel-app/docs/flows/flows/plan-a-trip.md)

<h3 id="flow-sign-in-and-out">Sign up, sign in and sign out</h3>

`sign-in-and-out` · status: shipped · starts at `auth.welcome`

**Goal:** get from a signed-out app to your trips, check the account, and
sign out again.

![Diagram of the flow “Sign up, sign in and sign out”; its steps are listed below it](/examples/travel-app/flows/sign-in-and-out.svg)

#### Steps

1. Tap `@auth.welcome#sign-up`, or `@auth.welcome#sign-in` with an account
   already.
2. To sign up, fill in `@auth.sign-up#details` and tap `@auth.sign-up#create`.
3. To sign in, fill in `@auth.sign-in#credentials` and tap
   `@auth.sign-in#sign-in`.
4. Either way `@home.trips` opens, empty until you plan or join a trip.
5. Tap `@home.trips#settings` to open `@settings.main`.
6. See your name and email on `@settings.account`, opened with
   `@settings.main#account`.
7. Back on `@settings.main`, tap `@settings.main#sign-out` to return to
   `@auth.welcome`.

#### Platform adaptations

- **web:** there is no account screen; step 6 happens in
  `@settings.main#profile`.

[The flow's source](https://github.com/c65llc/starboard/blob/main/examples/travel-app/docs/flows/flows/sign-in-and-out.md)

## Screens

The catalog `starboard generate` writes to `generated/screens.md`, with a wireframe for each form factor a screen is on.

### auth

#### Sign in (`auth.sign-in`)

- Purpose: Sign in with an email address and a password.
- Presentation: push
- Status: shipped
- Platforms: ios, android, web

![auth.sign-in on phone](/examples/travel-app/wireframes/auth.sign-in.phone.svg)
![auth.sign-in on web-narrow](/examples/travel-app/wireframes/auth.sign-in.web-narrow.svg)
![auth.sign-in on web-wide](/examples/travel-app/wireframes/auth.sign-in.web-wide.svg)

Files:

- ios: [src/ios/Screens/Auth/SignInView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Auth/SignInView.swift)
- android: [src/android/SignInScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/SignInScreen.kt)
- web: [src/web/routes/sign-in/+page.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/routes/sign-in/+page.svelte)

Screenshots: none.

Navigates to:

- `auth.sign-up`
- `home.trips`

Reached from:

- `auth.sign-up`
- `auth.welcome`

Used in flows:

- [Sign up, sign in and sign out](#flow-sign-in-and-out)

#### Create an account (`auth.sign-up`)

- Purpose: Create an account with a name, an email address and a password.
- Presentation: push
- Status: shipped
- Platforms: ios, android, web

![auth.sign-up on phone](/examples/travel-app/wireframes/auth.sign-up.phone.svg)
![auth.sign-up on web-narrow](/examples/travel-app/wireframes/auth.sign-up.web-narrow.svg)
![auth.sign-up on web-wide](/examples/travel-app/wireframes/auth.sign-up.web-wide.svg)

Files:

- ios: [src/ios/Screens/Auth/SignUpView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Auth/SignUpView.swift)
- android: [src/android/SignUpScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/SignUpScreen.kt)
- web: [src/web/routes/sign-up/+page.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/routes/sign-up/+page.svelte)

Screenshots: none.

Navigates to:

- `auth.sign-in`
- `home.trips`

Reached from:

- `auth.sign-in`
- `auth.welcome`

Used in flows:

- [Sign up, sign in and sign out](#flow-sign-in-and-out)

#### Welcome (`auth.welcome`)

- Purpose: The first screen of a signed-out app; create an account or sign in.
- Presentation: root
- Status: shipped
- Platforms: ios, android, web

![auth.welcome on phone](/examples/travel-app/wireframes/auth.welcome.phone.svg)
![auth.welcome on web-narrow](/examples/travel-app/wireframes/auth.welcome.web-narrow.svg)
![auth.welcome on web-wide](/examples/travel-app/wireframes/auth.welcome.web-wide.svg)

Files:

- ios: [src/ios/Screens/Auth/WelcomeView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Auth/WelcomeView.swift)
- android: [src/android/WelcomeScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/WelcomeScreen.kt)
- web: [src/web/routes/welcome/+page.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/routes/welcome/+page.svelte)

Screenshots: none.

Navigates to:

- `auth.sign-in`
- `auth.sign-up`

Reached from:

- `settings.account`
- `settings.main`

Used in flows:

- [Sign up, sign in and sign out](#flow-sign-in-and-out)

### home

#### New trip (`home.new-trip`)

- Purpose: Name a trip and choose its dates.
- Presentation: sheet
- Status: shipped
- Platforms: ios, android, web

![home.new-trip on phone](/examples/travel-app/wireframes/home.new-trip.phone.svg)
![home.new-trip on web-narrow](/examples/travel-app/wireframes/home.new-trip.web-narrow.svg)
![home.new-trip on web-wide](/examples/travel-app/wireframes/home.new-trip.web-wide.svg)

Files:

- ios: [src/ios/Screens/Home/NewTripView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Home/NewTripView.swift)
- android: [src/android/NewTripScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/NewTripScreen.kt)
- web: [src/web/components/NewTripSheet.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/components/NewTripSheet.svelte)

Screenshots: none.

Navigates to:

- `trip.timeline`

Reached from:

- `home.trips`

Used in flows:

- [Plan a trip](#flow-plan-a-trip)

#### Your trips (`home.trips`)

- Purpose: Every trip you plan or travel on, the next one first.
- Presentation: root
- Status: shipped
- Platforms: ios, android, web

![home.trips on phone](/examples/travel-app/wireframes/home.trips.phone.svg)
![home.trips on web-narrow](/examples/travel-app/wireframes/home.trips.web-narrow.svg)
![home.trips on web-wide](/examples/travel-app/wireframes/home.trips.web-wide.svg)

Files:

- ios: [src/ios/Screens/Home/TripsView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Home/TripsView.swift)
- android: [src/android/TripsScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/TripsScreen.kt)
- web: [src/web/routes/+page.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/routes/+page.svelte)

Screenshots: none.

Navigates to:

- `home.new-trip`
- `settings.main`
- `sharing.join`
- `trip.timeline`

Reached from:

- `auth.sign-in`
- `auth.sign-up`
- `sharing.join`

Used in flows:

- [Join a trip](#flow-join-a-trip)
- [Look around a trip](#flow-look-around-a-trip)
- [Plan a trip](#flow-plan-a-trip)
- [Sign up, sign in and sign out](#flow-sign-in-and-out)

### trip

#### Checklist (`trip.checklist`)

- Purpose: What has to be done before the trip, and who is doing it.
- Presentation: tab
- Status: shipped
- Platforms: ios, android, web

![trip.checklist on phone](/examples/travel-app/wireframes/trip.checklist.phone.svg)
![trip.checklist on web-narrow](/examples/travel-app/wireframes/trip.checklist.web-narrow.svg)
![trip.checklist on web-wide](/examples/travel-app/wireframes/trip.checklist.web-wide.svg)

Files:

- ios: [src/ios/Screens/Trip/ChecklistView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Trip/ChecklistView.swift)
- android: [src/android/ChecklistScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/ChecklistScreen.kt)
- web: [src/web/routes/trip/checklist/+page.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/routes/trip/checklist/+page.svelte)

Screenshots: none.

Navigates to:

- `trip.checklist`
- `trip.inbox`
- `trip.map`
- `trip.packing`
- `trip.timeline`

Reached from:

- `trip.checklist`
- `trip.inbox`
- `trip.map`
- `trip.timeline`

Used in flows:

- [Pack for a trip](#flow-pack-for-a-trip)

#### Day (`trip.day`)

- Purpose: One day of the trip on its own, with its places on a map.
- Presentation: push
- Status: shipped
- Platforms: ios, android, web

![trip.day on phone](/examples/travel-app/wireframes/trip.day.phone.svg)
![trip.day on web-narrow](/examples/travel-app/wireframes/trip.day.web-narrow.svg)
![trip.day on web-wide](/examples/travel-app/wireframes/trip.day.web-wide.svg)

Files:

- ios: [src/ios/Screens/Trip/DayView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Trip/DayView.swift)
- android: [src/android/DayScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/DayScreen.kt)
- web: [src/web/routes/trip/day/+page.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/routes/trip/day/+page.svelte)

Screenshots: none.

Navigates to:

- `activity.add`
- `activity.detail`

Reached from:

- `trip.timeline`

Used in flows:

- [Look around a trip](#flow-look-around-a-trip)

#### Inbox (`trip.inbox`)

- Purpose: The invitations to activities that you have not answered yet.
- Presentation: tab
- Status: shipped
- Platforms: ios, android, web

![trip.inbox on phone](/examples/travel-app/wireframes/trip.inbox.phone.svg)
![trip.inbox on web-narrow](/examples/travel-app/wireframes/trip.inbox.web-narrow.svg)
![trip.inbox on web-wide](/examples/travel-app/wireframes/trip.inbox.web-wide.svg)

Files:

- ios: [src/ios/Screens/Trip/InboxView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Trip/InboxView.swift)
- android: [src/android/InboxScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/InboxScreen.kt)
- web: [src/web/routes/trip/inbox/+page.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/routes/trip/inbox/+page.svelte)

Screenshots: none.

Navigates to:

- `activity.detail`
- `trip.checklist`
- `trip.inbox`
- `trip.map`
- `trip.timeline`

Reached from:

- `trip.checklist`
- `trip.inbox`
- `trip.map`
- `trip.timeline`

Used in flows:

- [Answer the inbox](#flow-answer-the-inbox)

#### Trip info (`trip.info`)

- Purpose: The trip's dates, places and people, and its join code.
- Presentation: push
- Status: shipped
- Platforms: ios, android, web

![trip.info on phone](/examples/travel-app/wireframes/trip.info.phone.svg)
![trip.info on web-narrow](/examples/travel-app/wireframes/trip.info.web-narrow.svg)
![trip.info on web-wide](/examples/travel-app/wireframes/trip.info.web-wide.svg)

Files:

- ios: [src/ios/Screens/Trip/TripInfoView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Trip/TripInfoView.swift)
- android: [src/android/TripInfoScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/TripInfoScreen.kt)
- web: [src/web/routes/trip/info/+page.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/routes/trip/info/+page.svelte)

Screenshots: none.

Navigates to:

- `sharing.roster`

Reached from:

- `trip.timeline`

Used in flows:

- [Invite a traveller](#flow-invite-a-traveller)
- [Look around a trip](#flow-look-around-a-trip)

#### Trip map (`trip.map`)

- Purpose: Where each activity is, day by day.
- Presentation: tab
- Status: shipped
- Platforms: ios, android, web

![trip.map on phone](/examples/travel-app/wireframes/trip.map.phone.svg)
![trip.map on web-narrow](/examples/travel-app/wireframes/trip.map.web-narrow.svg)
![trip.map on web-wide](/examples/travel-app/wireframes/trip.map.web-wide.svg)

Files:

- ios: [src/ios/Screens/Trip/TripMapView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Trip/TripMapView.swift)
- android: [src/android/TripMapScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/TripMapScreen.kt)
- web: [src/web/routes/trip/map/+page.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/routes/trip/map/+page.svelte)

Screenshots: none.

Navigates to:

- `trip.checklist`
- `trip.inbox`
- `trip.map`
- `trip.timeline`

Reached from:

- `trip.checklist`
- `trip.inbox`
- `trip.map`
- `trip.timeline`

Used in flows:

- [Look around a trip](#flow-look-around-a-trip)

#### Packing list (`trip.packing`)

- Purpose: What to bring, and who brings each thing so nothing is packed twice.
- Presentation: push
- Status: proposed
- Platforms: ios, android, web

![trip.packing on phone](/examples/travel-app/wireframes/trip.packing.phone.svg)
![trip.packing on web-narrow](/examples/travel-app/wireframes/trip.packing.web-narrow.svg)
![trip.packing on web-wide](/examples/travel-app/wireframes/trip.packing.web-wide.svg)

Files:

- ios: `src/ios/Screens/Trip/PackingView.swift`
- android: `src/android/PackingScreen.kt`
- web: `src/web/routes/trip/packing/+page.svelte`

Screenshots: none.

Navigates to: none.

Reached from:

- `trip.checklist`

Used in flows:

- [Pack for a trip](#flow-pack-for-a-trip)

#### Timeline (`trip.timeline`)

- Purpose: The trip's days in order, with what happens on each; the trip's first tab.
- Presentation: tab
- Status: shipped
- Platforms: ios, android, web

![trip.timeline on phone](/examples/travel-app/wireframes/trip.timeline.phone.svg)
![trip.timeline on web-narrow](/examples/travel-app/wireframes/trip.timeline.web-narrow.svg)
![trip.timeline on web-wide](/examples/travel-app/wireframes/trip.timeline.web-wide.svg)

Files:

- ios: [src/ios/Screens/Trip/TimelineView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Trip/TimelineView.swift)
- android: [src/android/TimelineScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/TimelineScreen.kt)
- web: [src/web/routes/trip/timeline/+page.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/routes/trip/timeline/+page.svelte)

Screenshots: none.

Navigates to:

- `activity.add`
- `activity.detail`
- `trip.checklist`
- `trip.day`
- `trip.inbox`
- `trip.info`
- `trip.map`
- `trip.timeline`

Reached from:

- `activity.add`
- `home.new-trip`
- `home.trips`
- `sharing.join`
- `trip.checklist`
- `trip.inbox`
- `trip.map`
- `trip.timeline`

Used in flows:

- [Add an activity](#flow-add-activity)
- [Answer the inbox](#flow-answer-the-inbox)
- [Join a trip](#flow-join-a-trip)
- [Look around a trip](#flow-look-around-a-trip)
- [Pack for a trip](#flow-pack-for-a-trip)
- [Plan a trip](#flow-plan-a-trip)

### activity

#### Add activity (`activity.add`)

- Purpose: Put something on one day of the trip.
- Presentation: sheet
- Status: shipped
- Platforms: ios, android, web

![activity.add on phone](/examples/travel-app/wireframes/activity.add.phone.svg)
![activity.add on web-narrow](/examples/travel-app/wireframes/activity.add.web-narrow.svg)
![activity.add on web-wide](/examples/travel-app/wireframes/activity.add.web-wide.svg)

Files:

- ios: [src/ios/Screens/Activity/ActivityEditorView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Activity/ActivityEditorView.swift)
- android: [src/android/ActivityEditorScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/ActivityEditorScreen.kt)
- web: [src/web/components/ActivityEditorSheet.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/components/ActivityEditorSheet.svelte)

Screenshots: none.

Navigates to:

- `activity.place-search`
- `trip.timeline`

Reached from:

- `activity.detail`
- `activity.place-search`
- `trip.day`
- `trip.timeline`

Used in flows:

- [Add an activity](#flow-add-activity)

#### Activity (`activity.detail`)

- Purpose: One activity's time, place, notes and who is going.
- Presentation: push
- Status: shipped
- Platforms: ios, android, web

![activity.detail on phone](/examples/travel-app/wireframes/activity.detail.phone.svg)
![activity.detail on web-narrow](/examples/travel-app/wireframes/activity.detail.web-narrow.svg)
![activity.detail on web-wide](/examples/travel-app/wireframes/activity.detail.web-wide.svg)

Files:

- ios: [src/ios/Screens/Activity/ActivityDetailView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Activity/ActivityDetailView.swift)
- android: [src/android/ActivityDetailScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/ActivityDetailScreen.kt)
- web: [src/web/routes/trip/activity/+page.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/routes/trip/activity/+page.svelte)

Screenshots: none.

Navigates to:

- `activity.add`
- `activity.invite`

Reached from:

- `activity.invite`
- `trip.day`
- `trip.inbox`
- `trip.timeline`

Used in flows:

- [Answer the inbox](#flow-answer-the-inbox)
- [Look around a trip](#flow-look-around-a-trip)

#### Invite to activity (`activity.invite`)

- Purpose: Ask travellers on the trip to come to one activity.
- Presentation: sheet
- Status: shipped
- Platforms: ios, android, web

![activity.invite on phone](/examples/travel-app/wireframes/activity.invite.phone.svg)
![activity.invite on web-narrow](/examples/travel-app/wireframes/activity.invite.web-narrow.svg)
![activity.invite on web-wide](/examples/travel-app/wireframes/activity.invite.web-wide.svg)

Files:

- ios: [src/ios/Screens/Activity/ActivityInviteView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Activity/ActivityInviteView.swift)
- android: [src/android/ActivityInviteScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/ActivityInviteScreen.kt)
- web: [src/web/components/ActivityInviteSheet.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/components/ActivityInviteSheet.svelte)

Screenshots: none.

Navigates to:

- `activity.detail`

Reached from:

- `activity.detail`

Used in flows:

- [Answer the inbox](#flow-answer-the-inbox)

#### Find a place (`activity.place-search`)

- Purpose: Search for the place an activity happens.
- Presentation: push
- Status: shipped
- Platforms: ios, android, web

![activity.place-search on phone](/examples/travel-app/wireframes/activity.place-search.phone.svg)
![activity.place-search on web-narrow](/examples/travel-app/wireframes/activity.place-search.web-narrow.svg)
![activity.place-search on web-wide](/examples/travel-app/wireframes/activity.place-search.web-wide.svg)

Files:

- ios: [src/ios/Screens/Activity/PlaceSearchView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Activity/PlaceSearchView.swift)
- android: [src/android/PlaceSearchScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/PlaceSearchScreen.kt)
- web: [src/web/components/PlaceSearch.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/components/PlaceSearch.svelte)

Screenshots: none.

Navigates to:

- `activity.add`

Reached from:

- `activity.add`

Used in flows:

- [Add an activity](#flow-add-activity)

### sharing

#### Invite someone (`sharing.invite`)

- Purpose: Send an invitation to the trip by email.
- Presentation: sheet
- Status: ios: shipped, android: proposed, web: shipped
- Platforms: ios, android, web

![sharing.invite on phone](/examples/travel-app/wireframes/sharing.invite.phone.svg)
![sharing.invite on web-narrow](/examples/travel-app/wireframes/sharing.invite.web-narrow.svg)
![sharing.invite on web-wide](/examples/travel-app/wireframes/sharing.invite.web-wide.svg)

Files:

- ios: [src/ios/Screens/Sharing/InviteView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Sharing/InviteView.swift)
- android: `src/android/InviteScreen.kt`
- web: [src/web/components/InviteSheet.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/components/InviteSheet.svelte)

Screenshots: none.

Navigates to:

- `sharing.roster`

Reached from:

- `sharing.roster`

Used in flows:

- [Invite a traveller](#flow-invite-a-traveller)

#### Join a trip (`sharing.join`)

- Purpose: Join a trip with the code its organizer shared.
- Presentation: dialog
- Status: shipped
- Platforms: ios, android, web

![sharing.join on phone](/examples/travel-app/wireframes/sharing.join.phone.svg)
![sharing.join on web-narrow](/examples/travel-app/wireframes/sharing.join.web-narrow.svg)
![sharing.join on web-wide](/examples/travel-app/wireframes/sharing.join.web-wide.svg)

Files:

- ios: [src/ios/Screens/Sharing/JoinView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Sharing/JoinView.swift)
- android: [src/android/JoinScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/JoinScreen.kt)
- web: [src/web/components/JoinDialog.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/components/JoinDialog.svelte)

Screenshots: none.

Navigates to:

- `home.trips`
- `trip.timeline`

Reached from:

- `home.trips`

Used in flows:

- [Join a trip](#flow-join-a-trip)

#### People (`sharing.roster`)

- Purpose: Who is on the trip and what each person may do.
- Presentation: push
- Status: shipped
- Platforms: ios, android, web

![sharing.roster on phone](/examples/travel-app/wireframes/sharing.roster.phone.svg)
![sharing.roster on web-narrow](/examples/travel-app/wireframes/sharing.roster.web-narrow.svg)
![sharing.roster on web-wide](/examples/travel-app/wireframes/sharing.roster.web-wide.svg)

Files:

- ios: [src/ios/Screens/Sharing/RosterView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Sharing/RosterView.swift)
- android: [src/android/RosterScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/RosterScreen.kt)
- web: [src/web/routes/trip/people/+page.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/routes/trip/people/+page.svelte)

Screenshots: none.

Navigates to:

- `sharing.invite`

Reached from:

- `sharing.invite`
- `trip.info`

Used in flows:

- [Invite a traveller](#flow-invite-a-traveller)

### settings

#### Account (`settings.account`)

- Purpose: Change your name, email and password, or delete the account.
- Presentation: push
- Status: shipped
- Platforms: ios, android

![settings.account on phone](/examples/travel-app/wireframes/settings.account.phone.svg)

Files:

- ios: [src/ios/Screens/Settings/AccountView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Settings/AccountView.swift)
- android: [src/android/AccountScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/AccountScreen.kt)

Screenshots: none.

Navigates to:

- `auth.welcome`

Reached from:

- `settings.main`

Used in flows:

- [Sign up, sign in and sign out](#flow-sign-in-and-out)

#### Settings (`settings.main`)

- Purpose: Your profile, how the app behaves, and signing out.
- Presentation: push
- Status: shipped
- Platforms: ios, android, web

![settings.main on phone](/examples/travel-app/wireframes/settings.main.phone.svg)
![settings.main on web-narrow](/examples/travel-app/wireframes/settings.main.web-narrow.svg)
![settings.main on web-wide](/examples/travel-app/wireframes/settings.main.web-wide.svg)

Files:

- ios: [src/ios/Screens/Settings/SettingsView.swift](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/ios/Screens/Settings/SettingsView.swift)
- android: [src/android/SettingsScreen.kt](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/android/SettingsScreen.kt)
- web: [src/web/routes/settings/+page.svelte](https://github.com/c65llc/starboard/blob/main/examples/travel-app/src/web/routes/settings/+page.svelte)

Screenshots: none.

Navigates to:

- `auth.welcome`
- `settings.account`

Reached from:

- `home.trips`

Used in flows:

- [Sign up, sign in and sign out](#flow-sign-in-and-out)
