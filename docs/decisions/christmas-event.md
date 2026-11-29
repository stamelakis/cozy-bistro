# Christmas event (small version): the plan

Written 2026-11-29 as step 1 of STATUS Next #1, before any code.
**Status: approved by Andreas on 2026-11-29 with the recommended
choices 1a, 2a, 3a** (Christmas snow, serve 200 guests, Winter Lodge
theme). Going live still needs his OK on screen.

In the code the word "season" means the reset cycle, so this event is
called the **holiday event** everywhere in code and text (`holiday_*`).

## In one paragraph

From **15 December to 6 January** the whole street turns wintry: snowy
ground and trees outside, and a new **"Christmas snow"** weather that
looks like heavy snow but does not scare guests away. Every player gets
one goal: **serve 200 guests during the event**. Reaching it unlocks a
**"Winter Lodge" decor theme** (wall and floor colours) that the player
keeps for good, and that visitors see. The event switches itself on and
off by the calendar: nothing to start by hand, nothing left behind.

## What the facts in the code say (why the plan looks like this)

- **Snow costs guests today.** The existing "Snowy" weather makes guests
  come about half as often (1.9× slower) and "Cold Snap" 1.4× slower. Just
  making snow more frequent would make the event *poorer* than December
  without it. Hence a new weather kind.
- **Away time pays money, not guests.** When an owner is offline the
  restaurant is frozen and, on return, is paid its average earnings in one
  go; no guests are counted for that time. So "guests served" counts real
  play only, which is the point of an event (a reason to come back).
- **A starter restaurant serves roughly 6–10 guests per game day** (a game
  day is 12 real minutes), so 30–50 guests per hour of play. 200 guests is
  about 4–7 hours of play spread over 23 days. The number is one constant;
  I measure it on staging with a fresh restaurant and adjust before going
  live if it is clearly too hard or too easy.
- **Achievements are wiped by a reset** (`auth.rs`), so the keepsake cannot
  live there. It goes in its own small table keyed by the player's account,
  which no reset touches.
- **Decor themes are just wall + floor colours** (`v2/src/data/themes.ts`)
  and visitors already see them. A new theme is cheap and safe.

## Dates

- **Starts 15 Dec 2026, 00:00 UTC** (02:00 Greek time).
- **Ends 7 Jan 2027, 00:00 UTC**, i.e. it runs through all of 6 January.
- Both are fixed constants in one pure rule file, checked by tests.

## How it starts and ends by itself

- "Is the event on?" is a plain date check (now is between start and end).
  No scheduled job, so no bootstrap reducer to forget and nothing that can
  get stuck half-way.
- After the end: the counter stops, the progress chip and the winter look
  disappear, the weather table goes back to normal at the next weather
  change (at most 8 minutes later). **The keepsake stays.**
- **Test switch (admin only):** so we can try it on staging now, the admin
  can switch the event on for a few hours on one database. It is a time
  limit ("on until 18:00"), so it also switches itself off.

## What the player sees

1. **Winter look** (only page code): snow-white grass and ground, white
   tops on the street trees, warmer street lamps. Inside the restaurant
   nothing changes unless the player picks a theme.
2. **Christmas snow weather** ❄️🎄: heavy-snow picture, guests as on a
   normal day, tips +20%. During the event it replaces most of the
   ordinary snow and cold and some sunny turns (about 1 weather in 4).
   Older open pages that don't know it simply show sunny.
3. **A small progress chip** in the top bar: "🎄 142 / 200 guests". At 200
   a short celebration banner: "Winter Lodge theme unlocked – yours to keep".
4. **The keepsake:** "Winter Lodge" (cream-white walls, warm wood floor,
   tier 1, free to apply, no appeal bonus so it's looks only). Shown in the
   Decor list with a 🎄 mark; locked with "Holiday event keepsake" for
   anyone who didn't earn it.

No money prize: that keeps money rules untouched (no extra risk).

## Does it need a server change? Yes, a small one

- **One new table** `holiday_progress`: one row per account per event
  (`event_id` "winter-2026", guests counted, keepsake earned yes/no,
  when). A new table needs no column migration (the "append LAST with
  #[default]" rule only applies to existing tables). Ready for future
  events too.
- **One new table** `holiday_test`: the admin test switch (a single row
  with the "on until" time).
- **Counting:** where a served guest is added (`restaurant_sim.rs`, the
  `added_daily_served` line), +1 to the owner's row while the event is on.
  At 200 the keepsake flag is set in the same write.
- **Weather:** the 8-minute weather roll uses a holiday weight table during
  the event; the new kind's guest/tip numbers must match the page exactly
  (same rule as the other weather kinds).
- **Rules as pure functions** in a new `holiday_rules.rs` (dates, test
  switch, weight table, "count this guest?", "keepsake now?"), with tests
  in `rules-tests` (`npm run test:server`), like the guest wishes.
- **Order of publishing:** server first, then the regenerated page right
  after (CLAUDE.md gotcha). Staging first, live only with your OK.

## Timeline

- Your yes by **1 Dec**.
- Build: **2 sessions** (server + tests, then page + look).
- On staging with the test switch: about **5–8 Dec**; you try it there.
- Live publish (with your OK): **by 12 Dec**, switched off until 15 Dec.
- A check on 15 Dec that it switched on, and on 7 Jan that it ended.

## Done when

`npm run test:server` passes with tests for the dates, the test switch,
the counting and the keepsake; on staging with the test switch on, the
winter look and Christmas snow show, serving guests moves the chip, and
reaching the target unlocks Winter Lodge, which is still there after the
switch is off and the page is reloaded; then, with Andreas's OK, the
server and page are live by 12 Dec with the event still off, and on
15 Dec the event is seen switched on by itself on cozy-bistro.com.

## Choices for Andreas (recommended first)

1. **Weather:** (a) new Christmas snow that keeps guests normal
   [recommended]; (b) just make ordinary snow more frequent (simpler, but
   fewer guests in December); (c) no weather change.
2. **Goal:** (a) serve 200 guests during the event [recommended];
   (b) finish all three daily goals on 8 different game days (good for
   regular players, but the daily goals are already a "chore"); (c) a
   bigger target such as 400 for keen players only.
3. **Keepsake:** (a) Winter Lodge theme [recommended]; (b) a ❄️ badge next
   to the restaurant name on the street and leaderboard; (c) both, about
   half a session more; (d) a Christmas tree you can place: the nicest,
   but a new 3D model and the furniture price list, probably a third
   session and a date risk.
